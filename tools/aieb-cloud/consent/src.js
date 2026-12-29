import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const status = document.querySelector('#status');
const login = document.querySelector('#login');
const consent = document.querySelector('#consent');
const id = new URLSearchParams(location.search).get('authorization_id');
if (!url || !key || !id) {
  status.textContent = 'Supabase 설정 또는 authorization_id가 없습니다.';
} else {
  const client = createClient(url, key);
  const showError = (error) => { status.textContent = error.message || String(error); };
  const load = async () => {
    const { data: { session }, error } = await client.auth.getSession();
    if (error) throw error;
    login.hidden = !!session;
    consent.hidden = true;
    if (!session) { status.textContent = '계정으로 로그인하세요.'; return; }
    const details = await client.auth.oauth.getAuthorizationDetails(id);
    if (details.error) throw details.error;
    if ('redirect_url' in details.data) {
      location.assign(details.data.redirect_url);
      return;
    }
    const d = details.data;
    document.querySelector('#details').textContent =
      `${d.client.name} 연결 요청 · 계정 ${d.user.email} · 권한 ${d.scope}. 공유한 본문 읽기와 카드 제안을 허용합니다.`;
    status.textContent = '';
    consent.hidden = false;
  };
  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(login);
    const { error } = await client.auth.signInWithPassword({
      email: String(form.get('email')), password: String(form.get('password')),
    });
    if (error) showError(error); else { login.reset(); await load().catch(showError); }
  });
  document.querySelector('#signup').onclick = async () => {
    if (!login.reportValidity()) return;
    const form = new FormData(login);
    const { data, error } = await client.auth.signUp({
      email: String(form.get('email')), password: String(form.get('password')),
      options: { emailRedirectTo: location.href },
    });
    if (error) showError(error);
    else if (data.session) { login.reset(); await load().catch(showError); }
    else status.textContent = '이메일의 확인 링크를 열어 주세요.';
  };
  document.querySelector('#google').onclick = async () => {
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo: location.href },
    });
    if (error) showError(error);
  };
  for (const action of ['allow', 'deny']) {
    document.querySelector('#' + action).onclick = async () => {
      consent.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      const response = action === 'allow'
        ? await client.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
        : await client.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
      if (response.error) {
        showError(response.error);
        consent.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      } else if (response.data?.redirect_url) location.assign(response.data.redirect_url);
    };
  }
  void load().catch(showError);
}
