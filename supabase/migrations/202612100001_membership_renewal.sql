-- Apply before deploying the renewal-aware backend. No secrets or member data are embedded.
BEGIN;

DO $$ BEGIN
    IF to_regprocedure('private.verify_rpc_secret(text)') IS NULL THEN
        RAISE EXCEPTION 'Verify the existing RPC secret helper before applying this migration';
    END IF;
END $$;

CREATE TABLE public.flow_payment_attempts (
    tx_ref text PRIMARY KEY,
    membership_id bigint NOT NULL REFERENCES public.memberships(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    plan_slug text NOT NULL REFERENCES public.plans(slug),
    amount_ngn integer NOT NULL CHECK (amount_ngn > 0),
    duration_months integer NOT NULL CHECK (duration_months > 0),
    flw_ref text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    confirmed_at timestamptz
);
ALTER TABLE public.flow_payment_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flow_payment_attempts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.server_prepare_flutterwave_payment(
    p_secret text, p_tx_ref text, p_user_id uuid, p_plan_slug text, p_amount_ngn integer
) RETURNS SETOF public.memberships
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_plan public.plans%ROWTYPE;
    v_member public.memberships%ROWTYPE;
BEGIN
    IF NOT private.verify_rpc_secret(p_secret) THEN
        RAISE EXCEPTION 'Unauthorized RPC invocation' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL OR NULLIF(p_tx_ref, '') IS NULL THEN
        RAISE EXCEPTION 'Missing payment owner or reference';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
    SELECT * INTO STRICT v_plan FROM public.plans
    WHERE slug = p_plan_slug AND is_active AND currency = 'NGN';
    IF v_plan.price_ngn IS DISTINCT FROM p_amount_ngn THEN
        RAISE EXCEPTION 'Payment amount does not match selected plan';
    END IF;
    SELECT * INTO v_member FROM public.memberships WHERE user_id = p_user_id
    ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
        INSERT INTO public.memberships(user_id, plan_slug, amount_ngn, status)
        VALUES (p_user_id, p_plan_slug, p_amount_ngn, 'pending_payment') RETURNING * INTO v_member;
    END IF;
    -- Starting checkout never replaces the current entitlement or its payment reference.
    INSERT INTO public.flow_payment_attempts(tx_ref,membership_id,user_id,plan_slug,amount_ngn,duration_months)
    VALUES(p_tx_ref,v_member.id,p_user_id,p_plan_slug,p_amount_ngn,v_plan.duration_months);
    RETURN NEXT v_member;
END;
$$;
REVOKE ALL ON FUNCTION public.server_prepare_flutterwave_payment(text,text,uuid,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_prepare_flutterwave_payment(text,text,uuid,text,integer) TO anon, authenticated;

-- Do not CASCADE: unexpected dependencies must stop the migration for review.
DROP FUNCTION IF EXISTS public.server_confirm_flutterwave_payment(text,text,uuid,text,integer,text,integer);
CREATE FUNCTION public.server_confirm_flutterwave_payment(
    p_secret text, p_tx_ref text, p_user_id uuid, p_plan_slug text,
    p_amount_ngn integer, p_flw_ref text, p_months integer
) RETURNS SETOF public.memberships
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_attempt public.flow_payment_attempts%ROWTYPE;
    v_member public.memberships%ROWTYPE;
    v_was_expired boolean;
BEGIN
    IF NOT private.verify_rpc_secret(p_secret) THEN
        RAISE EXCEPTION 'Unauthorized RPC invocation' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL OR NULLIF(p_flw_ref, '') IS NULL THEN
        RAISE EXCEPTION 'Missing verified payment owner or reference';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
    SELECT * INTO v_attempt FROM public.flow_payment_attempts WHERE tx_ref = p_tx_ref FOR UPDATE;
    IF NOT FOUND THEN
        -- Old successful callbacks are duplicates, not new renewals. Unknown legacy
        -- checkout links must be reinitialized after migration; never grant them time.
        SELECT * INTO v_member FROM public.memberships
        WHERE user_id = p_user_id AND payment_provider = 'flutterwave'
          AND payment_reference = p_flw_ref AND paid_at IS NOT NULL
          AND plan_slug = p_plan_slug AND amount_ngn = p_amount_ngn
          AND p_months = (SELECT duration_months FROM public.plans WHERE slug = p_plan_slug)
        ORDER BY created_at DESC, id DESC LIMIT 1;
        IF FOUND THEN RETURN NEXT v_member; RETURN; END IF;
        RAISE EXCEPTION 'Checkout reference is not registered; start a fresh checkout';
    END IF;
    IF v_attempt.user_id IS DISTINCT FROM p_user_id OR v_attempt.plan_slug IS DISTINCT FROM p_plan_slug
       OR v_attempt.amount_ngn IS DISTINCT FROM p_amount_ngn OR v_attempt.duration_months IS DISTINCT FROM p_months THEN
        RAISE EXCEPTION 'Verified payment does not match registered checkout';
    END IF;
    SELECT * INTO STRICT v_member FROM public.memberships
    WHERE id = v_attempt.membership_id AND user_id = p_user_id FOR UPDATE;
    IF v_attempt.confirmed_at IS NOT NULL THEN
        IF v_attempt.flw_ref <> p_flw_ref THEN RAISE EXCEPTION 'Conflicting verified payment reference'; END IF;
        RETURN NEXT v_member; RETURN;
    END IF;
    v_was_expired := v_member.status = 'expired' OR v_member.expires_at <= now();
    -- Unique provider reference also prevents using a charge for two checkouts.
    UPDATE public.flow_payment_attempts SET flw_ref=p_flw_ref, confirmed_at=now() WHERE tx_ref=p_tx_ref;
    UPDATE public.memberships SET
        plan_slug=v_attempt.plan_slug, amount_ngn=v_attempt.amount_ngn, status='active',
        payment_provider='flutterwave', payment_reference=p_flw_ref,
        paid_at=now(), activated_at=COALESCE(activated_at,now()),
        expires_at=GREATEST(COALESCE(expires_at,now()),now()) + make_interval(days => v_attempt.duration_months * 30),
        expiry_warning_sent_at=NULL, telegram_removed_at=NULL, updated_at=now()
    WHERE id=v_member.id RETURNING * INTO v_member;
    IF v_was_expired THEN
        UPDATE public.telegram_invites SET status='expired'
        WHERE membership_id=v_member.id AND status IN ('pending_join','approved');
    END IF;
    RETURN NEXT v_member;
END;
$$;
REVOKE ALL ON FUNCTION public.server_confirm_flutterwave_payment(text,text,uuid,text,integer,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_confirm_flutterwave_payment(text,text,uuid,text,integer,text,integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.server_collect_expiry_actions(p_secret text,p_warning_hours integer DEFAULT 48)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb;
BEGIN
    IF NOT private.verify_rpc_secret(p_secret) THEN
        RAISE EXCEPTION 'Unauthorized RPC invocation' USING ERRCODE = '42501';
    END IF;
    -- Subscription expiry is independent of successful Telegram removal.
    WITH overdue AS (
        UPDATE public.memberships SET status='expired',updated_at=now()
        WHERE status='active' AND expires_at <= now() RETURNING id
    ) UPDATE public.telegram_invites SET status='expired'
      WHERE membership_id IN (SELECT id FROM overdue) AND status IN ('pending_join','approved');
    SELECT jsonb_build_object(
        'warnings',COALESCE(jsonb_agg(row_data) FILTER (WHERE kind='warning'),'[]'::jsonb),
        'expired',COALESCE(jsonb_agg(row_data) FILTER (WHERE kind='expired'),'[]'::jsonb)
    ) INTO v_result FROM (
        SELECT CASE WHEN m.status='active' THEN 'warning' ELSE 'expired' END AS kind,
        jsonb_build_object('membership_id',m.id,'user_id',m.user_id,'order_code',m.order_code,
            'full_name',p.full_name,'email',p.email,'whatsapp_phone',p.whatsapp_phone,
            'plan_slug',m.plan_slug,'plan_name',pl.name,'amount_ngn',m.amount_ngn,
            'expires_at',m.expires_at,'telegram_user_id',(
                SELECT c.telegram_user_id FROM public.telegram_claims c
                WHERE c.membership_id=m.id AND c.claimed_at IS NOT NULL
                ORDER BY c.claimed_at DESC LIMIT 1)) AS row_data
        FROM public.memberships m JOIN public.profiles p ON p.id=m.user_id JOIN public.plans pl ON pl.slug=m.plan_slug
        WHERE (m.status='active' AND m.expires_at>now()
            AND m.expires_at<=now()+make_interval(hours=>GREATEST(COALESCE(p_warning_hours,48),1))
            AND m.expiry_warning_sent_at IS NULL)
        OR (m.status='expired' AND m.expires_at<=now() AND m.telegram_removed_at IS NULL)
    ) actions;
    RETURN v_result;
END;
$$;

CREATE FUNCTION public.server_expiry_action_current(
    p_secret text,p_membership_id bigint,p_expected_expires_at timestamptz,p_recover_removed boolean DEFAULT false
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_member public.memberships%ROWTYPE;
BEGIN
    IF NOT private.verify_rpc_secret(p_secret) THEN
        RAISE EXCEPTION 'Unauthorized RPC invocation' USING ERRCODE='42501';
    END IF;
    SELECT * INTO v_member FROM public.memberships WHERE id=p_membership_id FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    IF p_recover_removed AND v_member.status='active' AND v_member.expires_at>now() THEN
        -- A renewal won the race after the external kick. Enable a fresh invitation.
        UPDATE public.telegram_invites SET status='revoked'
        WHERE membership_id=p_membership_id AND status IN ('approved','pending_join');
        RETURN false;
    END IF;
    RETURN v_member.status='expired' AND v_member.expires_at<=now()
        AND v_member.expires_at=p_expected_expires_at AND v_member.telegram_removed_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.server_expiry_action_current(text,bigint,timestamptz,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_expiry_action_current(text,bigint,timestamptz,boolean) TO anon, authenticated;

-- Replace rather than overload: PostgREST must resolve the default fourth argument.
DROP FUNCTION public.server_mark_expiry_result(text,bigint,text);
CREATE FUNCTION public.server_mark_expiry_result(
    p_secret text,p_membership_id bigint,p_action text,p_expected_expires_at timestamptz DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
    IF NOT private.verify_rpc_secret(p_secret) THEN
        RAISE EXCEPTION 'Unauthorized RPC invocation' USING ERRCODE='42501';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('warned','expired') THEN
        RAISE EXCEPTION 'Invalid expiry action';
    END IF;
    IF p_expected_expires_at IS NULL THEN RETURN false; END IF;
    IF p_action='warned' THEN
        UPDATE public.memberships SET expiry_warning_sent_at=now(),updated_at=now()
        WHERE id=p_membership_id AND status='active' AND expires_at>now()
            AND expiry_warning_sent_at IS NULL
            AND (p_expected_expires_at IS NULL OR expires_at=p_expected_expires_at);
    ELSIF p_action='expired' THEN
        UPDATE public.memberships SET telegram_removed_at=now(),updated_at=now()
        WHERE id=p_membership_id AND status='expired' AND expires_at<=now()
            AND telegram_removed_at IS NULL
            AND (p_expected_expires_at IS NULL OR expires_at=p_expected_expires_at);
    ELSE RAISE EXCEPTION 'Invalid expiry action'; END IF;
    GET DIAGNOSTICS v_count=ROW_COUNT;
    RETURN v_count=1;
END;
$$;
REVOKE ALL ON FUNCTION public.server_mark_expiry_result(text,bigint,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_mark_expiry_result(text,bigint,text,timestamptz) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.server_collect_expiry_actions(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_collect_expiry_actions(text,integer) TO anon, authenticated;

-- Refresh PostgREST so checkout can resolve the new payment RPC immediately.
NOTIFY pgrst, 'reload schema';

COMMIT;
