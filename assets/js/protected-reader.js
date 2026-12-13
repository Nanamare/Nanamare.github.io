const reader = document.querySelector('#protected-reader');
const source = reader.dataset.source;
const status = document.querySelector('#protected-status');
const list = document.querySelector('#protected-list');
const title = document.querySelector('#protected-title');
const form = document.querySelector('#protected-form');
const password = document.querySelector('#protected-password');
const frame = document.querySelector('#protected-content');
const back = document.querySelector('#protected-back');
const button = form.querySelector('button');
const encoder = new TextEncoder();
const selected = new URLSearchParams(location.search).get('post');

async function unlock(id, secret) {
  const response = await fetch(`${source}${id}.bin`);
  if (!response.ok) throw new Error('Archive unavailable');
  const blob = new Uint8Array(await response.arrayBuffer());
  const input = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: blob.subarray(0, 16),
  }, input, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: blob.subarray(16, 28), additionalData: encoder.encode(`nanamare-protected-v1:${id}`),
  }, key, blob.subarray(28)));
}

async function init() {
  const response = await fetch(`${source}index.json`);
  if (!response.ok) throw new Error('Archive unavailable');
  const posts = await response.json();
  status.textContent = '';
  if (selected === null) {
    for (const { id, date, title: label } of posts) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = `?post=${encodeURIComponent(id)}`;
      link.textContent = label;
      row.append(`${date} `, link);
      list.append(row);
    }
    return;
  }

  back.hidden = false;
  const post = /^\d+$/.test(selected) && posts.find(({ id }) => id === selected);
  if (!post) {
    status.textContent = '글을 찾을 수 없습니다.';
    return;
  }
  title.textContent = post.title;
  title.hidden = false;
  form.hidden = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = '글을 여는 중입니다.';
    try {
      const html = await unlock(post.id, password.value);
      frame.srcdoc = `<!doctype html><html lang="ko"><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
        <style>html{color-scheme:light dark}body{font:1rem/1.65 system-ui,sans-serif;padding:0 .6rem}img{max-width:100%;height:auto}pre{overflow:auto;padding:1rem;background:#8882}</style>
        <main>${html}</main></html>`;
      form.hidden = true;
      title.hidden = true;
      frame.hidden = false;
      status.textContent = '보호글을 열었습니다.';
    } catch {
      status.textContent = '비밀번호가 일치하지 않거나 글을 불러올 수 없습니다.';
      password.focus();
    } finally {
      password.value = '';
      button.disabled = false;
    }
  });
}

init().catch(() => { status.textContent = '글 목록을 불러올 수 없습니다.'; });
