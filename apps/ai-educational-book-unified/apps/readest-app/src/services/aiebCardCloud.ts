import { supabase } from '@/utils/supabase';

export const cardCloudEnabled =
  process.env['NEXT_PUBLIC_AIEB_CLOUD_ENABLED'] === 'true' && supabase.configured;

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
  const user_id = await requireAccount();
  const { error } = await supabase.from('aieb_passages').insert({
    user_id, title: title.trim().slice(0, 300) || '선택한 본문', body: body.trim().slice(0, 20000),
  });
  if (error) throw error;
}

export async function listCloudProposals(): Promise<CloudCardProposal[]> {
  const user = await requireAccount();
  const { data, error } = await supabase.from('aieb_card_proposals')
    .select('id,deck,cards,aieb_passages!inner(title,body)')
    .eq('user_id', user).eq('status', 'proposed').order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as CloudCardProposal[];
}

export async function resolveCloudProposal(id: string, approve: boolean) {
  const user = await requireAccount();
  const { data, error } = await supabase.from('aieb_card_proposals')
    .update({ status: approve ? 'approved' : 'rejected' })
    .eq('id', id).eq('user_id', user).eq('status', 'proposed').select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('이미 처리된 제안입니다.');
}
