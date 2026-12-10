-- ============================================================================
-- SG LIMU: orders 테이블 컬럼 정규화 및 수령인 분리 지원 마이그레이션
-- 실행 방법: Supabase Dashboard -> SQL Editor 에 전체 내용을 붙여넣고 Run 실행
-- ============================================================================

-- 1. 정규화 컬럼 추가 (멱등성 보장: 이미 존재하면 무시)
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS user_id uuid,
    ADD COLUMN IF NOT EXISTS customer_email text,
    ADD COLUMN IF NOT EXISTS organization text,
    ADD COLUMN IF NOT EXISTS recipient_name text,
    ADD COLUMN IF NOT EXISTS recipient_phone text,
    ADD COLUMN IF NOT EXISTS address text,
    ADD COLUMN IF NOT EXISTS payment_method text,
    ADD COLUMN IF NOT EXISTS tid text,
    ADD COLUMN IF NOT EXISTS items jsonb,
    ADD COLUMN IF NOT EXISTS raw_total_price integer,
    ADD COLUMN IF NOT EXISTS used_points integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coupon_discount integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coupon_name text,
    ADD COLUMN IF NOT EXISTS customer_memo text,
    ADD COLUMN IF NOT EXISTS admin_memo text;

-- 2. 조회 성능용 인덱스
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

-- 3. 기존 레거시 데이터 백필 (customer_name 의 || 구분자 데이터에서 안전하게 추출)
CREATE OR REPLACE FUNCTION pg_temp.safe_jsonb(val text)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
BEGIN
    IF val IS NULL OR btrim(val) = '' THEN
        RETURN NULL;
    END IF;
    RETURN val::jsonb;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.safe_uuid(val text)
RETURNS uuid
LANGUAGE plpgsql
AS $$
BEGIN
    IF val IS NULL OR btrim(val) = '' THEN
        RETURN NULL;
    END IF;
    RETURN btrim(val)::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

-- 홈페이지 주문건 백필
UPDATE public.orders
SET
    payment_method = COALESCE(
        payment_method,
        NULLIF(split_part(customer_name, '||', 2), '')
    ),
    organization = COALESCE(
        organization,
        NULLIF(split_part(customer_name, '||', 3), '')
    ),
    items = COALESCE(
        items,
        pg_temp.safe_jsonb(split_part(customer_name, '||', 4))
    ),
    recipient_name = COALESCE(
        recipient_name,
        NULLIF(split_part(customer_name, '||', 1), '')
    ),
    recipient_phone = COALESCE(
        recipient_phone,
        NULLIF(customer_phone, '')
    ),
    tid = COALESCE(
        tid,
        substring(customer_name FROM '\|\|TID:([^|]+)')
    ),
    used_points = COALESCE(
        NULLIF(used_points, 0),
        COALESCE(NULLIF(substring(customer_name FROM '\|\|USED_POINTS:(\d+)'), '')::integer, 0)
    ),
    user_id = COALESCE(
        user_id,
        pg_temp.safe_uuid(substring(customer_name FROM '\|\|USER_ID:([^|]+)'))
    )
WHERE customer_name IS NOT NULL
  AND customer_name NOT LIKE '[전화] %';

-- 전화 발주건 백필
UPDATE public.orders
SET
    payment_method = COALESCE(payment_method, 'PHONE'),
    recipient_name = COALESCE(
        recipient_name,
        NULLIF(regexp_replace(split_part(customer_name, '||', 1), '^\[전화\]\s*', ''), '')
    ),
    recipient_phone = COALESCE(recipient_phone, NULLIF(customer_phone, '')),
    customer_memo = COALESCE(
        customer_memo,
        NULLIF(NULLIF(split_part(customer_name, '||', 3), '-'), '')
    )
WHERE customer_name LIKE '[전화] %';

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';
