import { supabase } from '@/utils/supabase';

export const cloudflareOrigin = (() => {
  try {
    const url = new URL(process.env['NEXT_PUBLIC_AIEB_CLOUDFLARE_URL'] || '');
    return url.protocol === 'https:' && url.pathname === '/' && !url.search && !url.hash
      ? url.origin : '';
  } catch { return ''; }
})();
export const cardCloudEnabled = !!cloudflareOrigin ||
  (process.env['NEXT_PUBLIC_AIEB_CLOUD_ENABLED'] === 'true' && supabase.configured);

export function setCloudflareToken(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('연결 키 형식이 올바르지 않습니다.');
  sessionStorage.setItem('aieb-cloudflare-token', token);
}
export function hasCloudflareToken() {
  return typeof window !== 'undefined' && !!sessionStorage.getItem('aieb-cloudflare-token');
}
export function clearCloudflareToken() {
  sessionStorage.removeItem('aieb-cloudflare-token');
}
async function cloudflareApi(path: string, method = 'GET', body?: unknown) {
  const token = sessionStorage.getItem('aieb-cloudflare-token');
  if (!token) throw new Error('Cloudflare 계정을 먼저 연결하세요.');
  const response = await fetch(cloudflareOrigin + '/api/' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error('클라우드 요청 실패 (' + response.status + ')');
  return response.json();
}

export interface CloudCardProposal {
  id: string;
  deck: string;
  cards: { front: string; back: string }[];
  aieb_passages: { title: string; body: string };
}

async function requireAccount() {
  if (!cardCloudEnabled) throw new Error('카드 클라우드 연결이 설정되지 않았습니다.');
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('AIEB 카드 클라우드에 먼저 로그인하세요.');
  return data.user.id;
}

export async function shareCardPassage(title: string, body: string) {
  if (cloudflareOrigin) {
    await cloudflareApi('passages', 'POST', {
      title: title.trim().slice(0, 300) || '선택한 본문', body: body.trim().slice(0, 20000),
    });
    return;
  }
  const user_id = await requireAccount();
  const { error } = await supabase.from('aieb_passages').insert({
    user_id, title: title.trim().slice(0, 300) || '선택한 본문', body: body.trim().slice(0, 20000),
  });
  if (error) throw error;
}

export async function listCloudProposals(): Promise<CloudCardProposal[]> {
  if (cloudflareOrigin) return await cloudflareApi('proposals') as CloudCardProposal[];
  const user = await requireAccount();
  const { data, error } = await supabase.from('aieb_card_proposals')
    .select('id,deck,cards,aieb_passages!inner(title,body)')
    .eq('user_id', user).eq('status', 'proposed').order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as CloudCardProposal[];
}

export async function resolveCloudProposal(id: string, approve: boolean) {
  if (cloudflareOrigin) {
    await cloudflareApi('proposals/' + encodeURIComponent(id), 'POST', { status: approve ? 'approved' : 'rejected' });
    return;
  }
  const user = await requireAccount();
  const { data, error } = await supabase.from('aieb_card_proposals')
    .update({ status: approve ? 'approved' : 'rejected' })
    .eq('id', id).eq('user_id', user).eq('status', 'proposed').select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('이미 처리된 제안입니다.');
}
