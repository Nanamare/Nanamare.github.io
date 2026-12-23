---
layout: page
title: 내 보호글
permalink: /protected/
analytics: false
referrer_policy: no-referrer
noindex: true
sitemap: false
---

<div id="protected-reader" data-source="{{ '/assets/protected/' | relative_url }}">
  <p id="protected-status" role="status">글 목록을 불러오는 중입니다.</p>
  <p><a id="protected-back" href="{{ '/protected/' | relative_url }}" hidden>← 글 목록</a></p>
  <ul id="protected-list"></ul>
  <h2 id="protected-title" hidden></h2>
  <form id="protected-form" hidden>
    <label for="protected-password">비밀번호</label>
    <input id="protected-password" type="password" required autocomplete="current-password">
    <button type="submit">글 열기</button>
  </form>
  <iframe id="protected-content" title="보호글 본문" sandbox="allow-popups allow-popups-to-escape-sandbox allow-downloads" width="100%" height="750" hidden></iframe>
  <noscript>보호글을 열려면 JavaScript를 켜 주세요.</noscript>
</div>

<script type="module" src="{{ '/assets/js/protected-reader.js' | relative_url }}"></script>
