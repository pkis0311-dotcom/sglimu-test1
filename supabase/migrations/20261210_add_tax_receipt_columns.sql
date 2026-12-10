-- ============================================================================
-- SG LIMU: orders 테이블 세금계산서 / 현금영수증 증빙 서류 컬럼 추가 마이그레이션
-- 실행 방법: Supabase Dashboard -> SQL Editor 에 전체 내용을 붙여넣고 Run 실행
-- ============================================================================

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS receipt_type text DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS receipt_biz_number text,
    ADD COLUMN IF NOT EXISTS receipt_company_name text,
    ADD COLUMN IF NOT EXISTS receipt_ceo_name text,
    ADD COLUMN IF NOT EXISTS receipt_email text,
    ADD COLUMN IF NOT EXISTS receipt_status text DEFAULT 'none';

CREATE INDEX IF NOT EXISTS idx_orders_receipt_status ON public.orders (receipt_status);

NOTIFY pgrst, 'reload schema';
