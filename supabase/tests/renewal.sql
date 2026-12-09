-- Synthetic regression fixture. Run ONLY in a disposable, empty local PostgreSQL DB.
-- psql: psql --no-psqlrc --set=ON_ERROR_STOP=1 --file=supabase/tests/renewal.sql
-- The \ir below loads the real migration; no production function is copied or edited.
-- A PGlite runner can split at that directive and execute the referenced migration.
-- Guard deliberately rejects pre-existing application schemas / Supabase roles.
DO $$ BEGIN
    IF to_regclass('public.memberships') IS NOT NULL
       OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='private')
       OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated')) THEN
        RAISE EXCEPTION 'Fixture requires a fresh disposable database; never run against Supabase';
    END IF;
END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA private;
CREATE FUNCTION private.verify_rpc_secret(p_secret text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(p_secret='synthetic-test-secret',false) $$;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
CREATE TABLE public.profiles (
    id uuid PRIMARY KEY, full_name text, email text, whatsapp_phone text
);
CREATE TABLE public.plans (
    slug text PRIMARY KEY, name text NOT NULL, price_ngn integer NOT NULL,
    duration_months integer NOT NULL, currency text NOT NULL DEFAULT 'NGN',
    is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.memberships (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.profiles(id),
    plan_slug text NOT NULL REFERENCES public.plans(slug), amount_ngn integer NOT NULL,
    order_code text NOT NULL DEFAULT 'SYNTHETIC',
    status text NOT NULL CHECK (status IN ('pending_payment','active','expired')),
    payment_provider text, payment_reference text, paid_at timestamptz,
    activated_at timestamptz, expires_at timestamptz, expiry_warning_sent_at timestamptz,
    telegram_removed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.telegram_claims (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    membership_id bigint NOT NULL REFERENCES public.memberships(id),
    telegram_user_id bigint, claimed_at timestamptz
);
CREATE TABLE public.telegram_invites (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    membership_id bigint NOT NULL REFERENCES public.memberships(id),
    status text NOT NULL CHECK (status IN ('pending_join','approved','expired','revoked'))
);
-- Only the old signature is needed to exercise the migration's DROP FUNCTION.
CREATE FUNCTION public.server_mark_expiry_result(text,bigint,text) RETURNS boolean
LANGUAGE sql AS $$ SELECT false $$;

\ir ../migrations/202612100001_membership_renewal.sql

BEGIN;
CREATE TEMP TABLE renewal_results (name text PRIMARY KEY, passed boolean NOT NULL, detail text);
CREATE FUNCTION private.test_assert(p_name text,p_passed boolean,p_detail text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$ BEGIN
    INSERT INTO renewal_results VALUES(p_name,COALESCE(p_passed,false),p_detail);
END $$;
-- Roll back each attempted call even if it unexpectedly succeeds, so a failing
-- rejection assertion does not contaminate the subsequent regression scenarios.
CREATE FUNCTION private.test_reject(p_name text,p_sql text,p_state text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$ DECLARE v_state text; v_message text; BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION 'Call unexpectedly succeeded' USING ERRCODE='ZX001';
    EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state=RETURNED_SQLSTATE,v_message=MESSAGE_TEXT;
    END;
    PERFORM private.test_assert(p_name,v_state<>'ZX001' AND (p_state IS NULL OR p_state=v_state),v_state||': '||v_message);
END $$;
INSERT INTO public.profiles VALUES
 ('00000000-0000-0000-0000-000000000001','Synthetic One','one@example.invalid','000'),
 ('00000000-0000-0000-0000-000000000002','Synthetic Two','two@example.invalid','000');
INSERT INTO public.plans(slug,name,price_ngn,duration_months,currency,is_active) VALUES
 ('monthly','Monthly',1000,1,'NGN',true),('quarterly','Quarterly',2500,3,'NGN',true),
 ('disabled','Disabled',1000,1,'NGN',false),('foreign','Foreign',1000,1,'USD',true);

DO $$ DECLARE
    s constant text := 'synthetic-test-secret';
    u constant uuid := '00000000-0000-0000-0000-000000000001';
    other_u constant uuid := '00000000-0000-0000-0000-000000000002';
    m public.memberships%ROWTYPE; before_m public.memberships%ROWTYPE;
    actions jsonb; old_expiry timestamptz; new_expiry timestamptz;
BEGIN
    SELECT * INTO m FROM public.server_prepare_flutterwave_payment(s,'initial',u,'monthly',1000);
    PERFORM private.test_assert('initial checkout is pending with no entitlement',m.status='pending_payment' AND m.expires_at IS NULL AND m.payment_reference IS NULL);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'initial',u,'monthly',1000,'charge-initial',1);
    PERFORM private.test_assert('initial confirmation grants 30 days',m.status='active' AND m.expires_at=now()+interval '30 days' AND m.activated_at=now() AND m.paid_at=now());
    PERFORM private.test_assert('attempt stores immutable plan snapshot',(SELECT duration_months=1 AND amount_ngn=1000 AND confirmed_at=now() AND flw_ref='charge-initial' FROM public.flow_payment_attempts WHERE tx_ref='initial'));
    before_m:=m;
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'initial',u,'monthly',1000,'charge-initial',1);
    PERFORM private.test_assert('duplicate callback does not extend or mutate',m IS NOT DISTINCT FROM before_m);
    PERFORM private.test_reject('duplicate charge reference conflict',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'initial',u,'monthly','different-charge'));

    UPDATE public.memberships SET expires_at=now()+interval '10 days',
        expiry_warning_sent_at=now()-interval '1 day',telegram_removed_at=now()-interval '1 day' WHERE id=m.id RETURNING * INTO before_m;
    INSERT INTO public.telegram_invites(membership_id,status) VALUES(m.id,'approved'),(m.id,'pending_join');
    SELECT * INTO m FROM public.server_prepare_flutterwave_payment(s,'early',u,'quarterly',2500);
    PERFORM private.test_assert('checkout preserves existing entitlement and reference',m IS NOT DISTINCT FROM before_m);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'early',u,'quarterly',2500,'charge-early',3);
    PERFORM private.test_assert('early renewal retains remaining time',m.expires_at=now()+interval '100 days' AND m.activated_at=before_m.activated_at AND m.plan_slug='quarterly' AND m.amount_ngn=2500);
    PERFORM private.test_assert('renewal resets warning and removal flags',m.expiry_warning_sent_at IS NULL AND m.telegram_removed_at IS NULL);
    PERFORM private.test_assert('early renewal preserves usable invites',(SELECT count(*)=2 FROM public.telegram_invites WHERE membership_id=m.id AND status IN ('approved','pending_join')));
    before_m:=m;
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'initial',u,'monthly',1000,'charge-initial',1);
    PERFORM private.test_assert('old duplicate returns current entitlement unchanged',m IS NOT DISTINCT FROM before_m);

    PERFORM public.server_prepare_flutterwave_payment(s,'older-checkout',u,'monthly',1000);
    PERFORM public.server_prepare_flutterwave_payment(s,'newer-checkout',u,'quarterly',2500);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'newer-checkout',u,'quarterly',2500,'charge-newer',3);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'older-checkout',u,'monthly',1000,'charge-older',1);
    PERFORM private.test_assert('out-of-order distinct payments each add purchased time once',m.expires_at=before_m.expires_at+interval '120 days' AND m.payment_reference='charge-older');
    before_m:=m;
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'newer-checkout',u,'quarterly',2500,'charge-newer',3);
    PERFORM private.test_assert('out-of-order replay never reapplies time',m IS NOT DISTINCT FROM before_m);

    PERFORM public.server_prepare_flutterwave_payment(s,'guards',u,'monthly',1000);
    PERFORM private.test_reject('wrong callback owner rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'guards',other_u,'monthly','charge-guards'));
    PERFORM private.test_reject('wrong callback plan rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'guards',u,'quarterly','charge-guards'));
    PERFORM private.test_reject('wrong callback amount rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,999,%L,1)',s,'guards',u,'monthly','charge-guards'));
    PERFORM private.test_reject('wrong callback duration rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,3)',s,'guards',u,'monthly','charge-guards'));
    PERFORM private.test_reject('NULL callback plan rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,NULL,1000,%L,1)',s,'guards',u,'charge-guards'));
    PERFORM private.test_reject('NULL callback amount rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,NULL,%L,1)',s,'guards',u,'monthly','charge-guards'));
    PERFORM private.test_reject('NULL callback duration rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,NULL)',s,'guards',u,'monthly','charge-guards'));
    PERFORM private.test_reject('missing callback owner rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,NULL,%L,1000,%L,1)',s,'guards','monthly','charge-guards'));
    PERFORM private.test_reject('empty provider reference rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'guards',u,'monthly',''));
    PERFORM private.test_reject('unknown checkout rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'unknown',u,'monthly','unknown-charge'));
    PERFORM private.test_reject('same charge cannot fund another checkout',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'guards',u,'monthly','charge-initial'),'23505');
    PERFORM private.test_assert('rejected callbacks leave entitlement untouched',(SELECT x IS NOT DISTINCT FROM before_m FROM public.memberships x WHERE id=m.id));
    PERFORM private.test_assert('rejected callbacks leave attempt unconfirmed',(SELECT confirmed_at IS NULL AND flw_ref IS NULL FROM public.flow_payment_attempts WHERE tx_ref='guards'));

    -- Legacy callback fallback returns an existing entitlement but never grants time.
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'unknown-legacy',u,'monthly',1000,'charge-older',1);
    PERFORM private.test_assert('legacy duplicate does not grant time',m IS NOT DISTINCT FROM before_m);
    PERFORM private.test_reject('legacy callback amount mismatch rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,999,%L,1)',s,'unknown-legacy',u,'monthly','charge-older'));
    PERFORM private.test_reject('legacy callback plan mismatch rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,1)',s,'unknown-legacy',u,'quarterly','charge-older'));
    PERFORM private.test_reject('legacy callback duration mismatch rejected',format('SELECT public.server_confirm_flutterwave_payment(%L,%L,%L,%L,1000,%L,3)',s,'unknown-legacy',u,'monthly','charge-older'));

    -- Expiry transitions do not depend on an external Telegram removal succeeding.
    UPDATE public.memberships SET expires_at=now()-interval '5 days',expiry_warning_sent_at=now(),telegram_removed_at=NULL WHERE id=m.id;
    INSERT INTO public.telegram_claims(membership_id,telegram_user_id,claimed_at)
        VALUES(m.id,101,now()-interval '2 days'),(m.id,202,now()-interval '1 day'),(m.id,303,NULL);
    actions:=public.server_collect_expiry_actions(s,48);
    PERFORM private.test_assert('collector expires overdue membership independent of kick',(SELECT status='expired' AND telegram_removed_at IS NULL FROM public.memberships WHERE id=m.id));
    PERFORM private.test_assert('collector invalidates overdue invites',(SELECT count(*)=2 FROM public.telegram_invites WHERE membership_id=m.id AND status='expired'));
    PERFORM private.test_assert('collector includes latest claimed Telegram identity',jsonb_array_length(actions->'expired')=1 AND actions->'expired'->0->>'telegram_user_id'='202');
    old_expiry:=now()-interval '5 days';
    PERFORM private.test_assert('expiry guard matches current expired entitlement',public.server_expiry_action_current(s,m.id,old_expiry));
    PERFORM private.test_assert('expiry guard rejects wrong timestamp',NOT public.server_expiry_action_current(s,m.id,old_expiry-interval '1 second'));
    PERFORM private.test_assert('expiry guard rejects unknown membership',NOT public.server_expiry_action_current(s,999999,old_expiry));
    PERFORM private.test_assert('stale removal mark rejected',NOT public.server_mark_expiry_result(s,m.id,'expired',old_expiry-interval '1 second'));
    PERFORM private.test_assert('matching removal mark accepted',public.server_mark_expiry_result(s,m.id,'expired',old_expiry));
    PERFORM private.test_assert('duplicate removal mark rejected',NOT public.server_mark_expiry_result(s,m.id,'expired',old_expiry));
    actions:=public.server_collect_expiry_actions(s,48);
    PERFORM private.test_assert('already removed member omitted',jsonb_array_length(actions->'expired')=0);
    PERFORM public.server_prepare_flutterwave_payment(s,'expired-renewal',u,'monthly',1000);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'expired-renewal',u,'monthly',1000,'charge-expired',1);
    PERFORM private.test_assert('expired renewal starts 30 days from now',m.status='active' AND m.expires_at=now()+interval '30 days');
    PERFORM private.test_assert('expired renewal clears warning and removal marks',m.expiry_warning_sent_at IS NULL AND m.telegram_removed_at IS NULL);
    -- Also renew an overdue member BEFORE the collector has set status='expired'.
    UPDATE public.memberships SET status='active',expires_at=now()-interval '1 hour' WHERE id=m.id;
    INSERT INTO public.telegram_invites(membership_id,status) VALUES(m.id,'approved'),(m.id,'pending_join');
    PERFORM public.server_prepare_flutterwave_payment(s,'overdue-before-collector',u,'monthly',1000);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'overdue-before-collector',u,'monthly',1000,'charge-overdue',1);
    PERFORM private.test_assert('overdue renewal before collector starts from now',m.status='active' AND m.expires_at=now()+interval '30 days');
    PERFORM private.test_assert('overdue renewal directly expires old invites',(SELECT count(*)=4 FROM public.telegram_invites WHERE membership_id=m.id AND status='expired'));
    PERFORM private.test_assert('stale removal guard after renewal rejects',NOT public.server_expiry_action_current(s,m.id,old_expiry));
    PERFORM private.test_assert('stale expiry mark after renewal rejects',NOT public.server_mark_expiry_result(s,m.id,'expired',old_expiry));
    INSERT INTO public.telegram_invites(membership_id,status) VALUES(m.id,'approved'),(m.id,'pending_join');
    PERFORM private.test_assert('recovery after renewal rejects old kick',NOT public.server_expiry_action_current(s,m.id,old_expiry,true));
    PERFORM private.test_assert('recovery revokes fresh invite eligibility',(SELECT count(*)=2 FROM public.telegram_invites WHERE membership_id=m.id AND status='revoked'));

    -- Warning idempotency and stale-token protection across a renewal.
    UPDATE public.memberships SET expires_at=now()+interval '24 hours' WHERE id=m.id;
    actions:=public.server_collect_expiry_actions(s,48);
    PERFORM private.test_assert('warning window collects expiring active member',jsonb_array_length(actions->'warnings')=1 AND jsonb_array_length(actions->'expired')=0);
    PERFORM private.test_assert('wrong warning token rejected',NOT public.server_mark_expiry_result(s,m.id,'warned',now()+interval '25 hours'));
    PERFORM private.test_assert('matching warning mark accepted',public.server_mark_expiry_result(s,m.id,'warned',now()+interval '24 hours'));
    PERFORM private.test_assert('duplicate warning mark rejected',NOT public.server_mark_expiry_result(s,m.id,'warned',now()+interval '24 hours'));
    actions:=public.server_collect_expiry_actions(s,48);
    PERFORM private.test_assert('warning mark suppresses repeat warnings',jsonb_array_length(actions->'warnings')=0);
    old_expiry:=now()+interval '24 hours';
    PERFORM public.server_prepare_flutterwave_payment(s,'warning-renewal',u,'monthly',1000);
    SELECT * INTO m FROM public.server_confirm_flutterwave_payment(s,'warning-renewal',u,'monthly',1000,'charge-warning',1);
    PERFORM private.test_assert('renewal resets previously sent warning',m.expiry_warning_sent_at IS NULL AND m.expires_at=old_expiry+interval '30 days');
    PERFORM private.test_assert('stale warning mark after renewal rejected',NOT public.server_mark_expiry_result(s,m.id,'warned',old_expiry));
    -- Nullable default is intentionally tested as a safety expectation.
    PERFORM private.test_assert('warning mark without expected timestamp rejects',NOT public.server_mark_expiry_result(s,m.id,'warned'));
    PERFORM private.test_reject('invalid expiry action rejected',format('SELECT public.server_mark_expiry_result(%L,%s,%L,NULL)',s,m.id,'invalid'));

    PERFORM private.test_reject('prepare rejects bad secret',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,1000)','bad','bad-secret',u,'monthly'),'42501');
    PERFORM private.test_reject('confirm rejects NULL secret',format('SELECT public.server_confirm_flutterwave_payment(NULL,%L,%L,%L,1000,%L,1)','guards',u,'monthly','charge-guards'),'42501');
    PERFORM private.test_reject('collect rejects bad secret',format('SELECT public.server_collect_expiry_actions(%L,48)','bad'),'42501');
    PERFORM private.test_reject('expiry guard rejects bad secret',format('SELECT public.server_expiry_action_current(%L,%s,NULL,false)','bad',m.id),'42501');
    PERFORM private.test_reject('mark rejects bad secret',format('SELECT public.server_mark_expiry_result(%L,%s,%L,NULL)','bad',m.id,'warned'),'42501');
    PERFORM private.test_reject('prepare rejects missing owner',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,NULL,%L,1000)',s,'no-owner','monthly'));
    PERFORM private.test_reject('prepare rejects empty checkout reference',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,1000)',s,'',u,'monthly'));
    PERFORM private.test_reject('prepare rejects mismatched amount',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,999)',s,'bad-amount',u,'monthly'));
    PERFORM private.test_reject('prepare rejects NULL amount',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,NULL)',s,'null-amount',u,'monthly'),'P0001');
    PERFORM private.test_reject('prepare rejects disabled plan',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,1000)',s,'disabled',u,'disabled'),'P0002');
    PERFORM private.test_reject('prepare rejects non-NGN plan',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,1000)',s,'foreign',u,'foreign'),'P0002');
    PERFORM private.test_reject('duplicate checkout reference rejected',format('SELECT public.server_prepare_flutterwave_payment(%L,%L,%L,%L,1000)',s,'initial',u,'monthly'),'23505');
    PERFORM private.test_assert('attempt table has RLS enabled',(SELECT relrowsecurity FROM pg_class WHERE oid='public.flow_payment_attempts'::regclass));
    PERFORM private.test_assert('anon cannot read attempts',NOT has_table_privilege('anon','public.flow_payment_attempts','SELECT'));
    PERFORM private.test_assert('authenticated cannot modify attempts',NOT has_table_privilege('authenticated','public.flow_payment_attempts','INSERT,UPDATE,DELETE'));
    PERFORM private.test_assert('anon can execute protected prepare RPC',has_function_privilege('anon','public.server_prepare_flutterwave_payment(text,text,uuid,text,integer)','EXECUTE'));
    PERFORM private.test_assert('old mark overload removed',to_regprocedure('public.server_mark_expiry_result(text,bigint,text)') IS NULL);
END $$;
SELECT name,passed,detail FROM renewal_results ORDER BY passed,name;
DO $$ DECLARE failures text; BEGIN
    SELECT string_agg(name,', ' ORDER BY name) INTO failures FROM renewal_results WHERE NOT passed;
    IF failures IS NOT NULL THEN RAISE EXCEPTION 'Renewal regression failures: %',failures; END IF;
END $$;
ROLLBACK;
