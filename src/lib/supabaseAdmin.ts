import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error(
    'Supabase 환경 변수(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)가 .env.local에 설정되지 않았습니다.'
  );
}

/**
 * 백엔드 서버 전용 Supabase 관리자 클라이언트
 * - service_role 비밀키를 사용하여 서버사이드에서 RLS 제약 없이
 *   원자적 온체인 결제 영수증 저장 및 유저 권한/크레딧 갱신을 수행합니다.
 */
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});
