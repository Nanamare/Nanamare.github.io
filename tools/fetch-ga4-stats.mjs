#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../_data/visitors.json');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const GA4_EARLIEST_DATE = '2015-08-14';
const DEFAULT_METRIC = 'totalUsers';

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function requestJson(urlString, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method,
        headers
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : {};
          } catch {
            parsed = { raw: text };
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            const detail =
              parsed?.error?.message ||
              parsed?.error_description ||
              parsed?.error ||
              text ||
              `HTTP ${res.statusCode}`;
            reject(new Error(`Request to ${url.hostname}${url.pathname} failed (${res.statusCode}): ${detail}`));
          }
        });
      }
    );

    req.on('error', reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

function parseServiceAccount(rawValue) {
  const trimmed = rawValue.trim();
  let jsonText = trimmed;

  if (!trimmed.startsWith('{')) {
    jsonText = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  }

  const parsed = JSON.parse(jsonText);
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('GA4_SERVICE_ACCOUNT_JSON must contain client_email and private_key.');
  }

  return {
    clientEmail: parsed.client_email,
    privateKey: parsed.private_key.replace(/\\n/g, '\n')
  };
}

function normalizePropertyId(rawPropertyId) {
  const cleaned = rawPropertyId.trim().replace(/^properties\//, '');
  if (/^G-/i.test(cleaned)) {
    throw new Error(
      `GA4_PROPERTY_ID looks like a Measurement ID (${cleaned}). Use the numeric Property ID from GA4 Admin -> Property details instead.`
    );
  }
  if (!/^\d+$/.test(cleaned)) {
    throw new Error(`GA4_PROPERTY_ID must be numeric (got "${cleaned}").`);
  }
  return cleaned;
}

async function getAccessToken({ clientEmail, privateKey }) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: GA4_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600
    })
  );

  const unsignedJwt = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = signer
    .sign(privateKey)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: `${unsignedJwt}.${signature}`
  }).toString();

  const tokenRes = await requestJson(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body)
    },
    body
  });

  if (!tokenRes.access_token) {
    throw new Error('Google OAuth token response did not include access_token.');
  }

  return tokenRes.access_token;
}

async function runSingleMetricReport(propertyId, accessToken, startDate, endDate, metricName) {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`;
  const payload = JSON.stringify({
    dateRanges: [{ startDate, endDate }],
    metrics: [{ name: metricName }]
  });

  const report = await requestJson(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    },
    body: payload
  });

  const rawVal = report?.rows?.[0]?.metricValues?.[0]?.value;
  return rawVal ? Number.parseInt(rawVal, 10) : 0;
}

function formatKstTimestamp(date) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const min = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min} KST`;
}

async function main() {
  const rawPropertyId = process.env.GA4_PROPERTY_ID || '';
  const rawServiceAccount = process.env.GA4_SERVICE_ACCOUNT_JSON || '';
  const metricName = (process.env.GA4_METRIC || DEFAULT_METRIC).trim();
  const totalStartDate = (process.env.GA4_START_DATE || GA4_EARLIEST_DATE).trim();

  if (!rawPropertyId.trim() || !rawServiceAccount.trim()) {
    console.log(
      '[GA4] GA4_PROPERTY_ID or GA4_SERVICE_ACCOUNT_JSON is not set. Keeping existing _data/visitors.json.'
    );
    return;
  }

  const propertyId = normalizePropertyId(rawPropertyId);
  const serviceAccount = parseServiceAccount(rawServiceAccount);
  const accessToken = await getAccessToken(serviceAccount);

  const [today, total] = await Promise.all([
    runSingleMetricReport(propertyId, accessToken, 'today', 'today', metricName),
    runSingleMetricReport(propertyId, accessToken, totalStartDate, 'today', metricName)
  ]);

  const now = new Date();
  const data = {
    configured: true,
    metric: metricName,
    today,
    total,
    updated_at: now.toISOString(),
    updated_at_kst: formatKstTimestamp(now)
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(`[GA4] Updated _data/visitors.json: today=${today}, total=${total} (${data.updated_at_kst})`);
}

main().catch((error) => {
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::warning title=GA4 visitor sync skipped::${error.message}`);
  } else {
    console.error(`[GA4] Failed to fetch stats: ${error.message}`);
  }
  if (process.env.GA4_STRICT === 'true') {
    process.exit(1);
  }
});
