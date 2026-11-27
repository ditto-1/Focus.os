import dns from 'node:dns/promises';

export interface EmailFormatResult {
  valid: boolean;
  normalizedEmail: string;
  domain: string;
  suggestion?: string;
  error?: string;
}

export interface EmailVerificationResult extends EmailFormatResult {
  dnsVerified: boolean;
}

const RESERVED_OR_FAKE_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.org',
  'test.net',
  'fake.com',
  'fakeemail.com',
  'asdf.com',
  'noreply.com',
  'no-reply.com',
  'localhost',
  'localhost.localdomain',
]);

const RESERVED_TLDS = new Set([
  'local',
  'localhost',
  'invalid',
  'example',
  'test',
  'internal',
  'lan',
  'home',
  'arpa',
]);

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'mailinator.net',
  'guerrillamail.com',
  'guerrillamail.org',
  'guerrillamail.net',
  'sharklasers.com',
  'grr.la',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  '10minutemail.com',
  '10minutemail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.net',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'mintemail.com',
  'fakeinbox.com',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io',
]);

const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gmai.com': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'protonmal.com': 'protonmail.com',
  'protonmial.com': 'protonmail.com',
};

const DNS_CACHE_TTL_MS = 10 * 60 * 1000;
const DNS_CACHE_MAX_ENTRIES = 500;
const DNS_TIMEOUT_MS = 3000;

interface CachedDnsCheck {
  ok: boolean;
  dnsVerified: boolean;
  error?: string;
  expiresAt: number;
}

const domainDnsCache = new Map<string, CachedDnsCheck>();

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutCode = 'ETIMEOUT'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`DNS lookup timed out after ${ms}ms`) as Error & { code?: string };
      err.code = timeoutCode;
      reject(err);
    }, ms);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function validateEmailFormat(rawEmail: string): EmailFormatResult {
  const normalized = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

  if (!normalized) {
    return {
      valid: false,
      normalizedEmail: '',
      domain: '',
      error: 'Email address is required.',
    };
  }

  if (normalized.length > 120) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain: '',
      error: 'Email address cannot exceed 120 characters.',
    };
  }

  const atParts = normalized.split('@');
  if (atParts.length !== 2) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain: '',
      error: 'Please provide a valid email address (e.g. name@domain.com).',
    };
  }

  const [localPart, domain] = atParts;

  if (!localPart || localPart.length > 64) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Please provide a valid email username before @.',
    };
  }

  if (
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart)
  ) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Please provide a valid email address format.',
    };
  }

  if (!domain || domain.length > 253 || !domain.includes('.') || domain.includes('..')) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Please enter a valid email domain (e.g. name@gmail.com).',
    };
  }

  const labels = domain.split('.');
  const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (labels.some((lbl) => !labelPattern.test(lbl))) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Email domain contains invalid characters.',
    };
  }

  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/.test(tld)) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Please enter a valid email domain extension.',
    };
  }

  const typoFix = COMMON_DOMAIN_TYPOS[domain];
  if (typoFix) {
    const suggestedEmail = `${localPart}@${typoFix}`;
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      suggestion: suggestedEmail,
      error: `Did you mean ${suggestedEmail}?`,
    };
  }

  if (RESERVED_TLDS.has(tld) || RESERVED_OR_FAKE_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Please enter a real, active email address rather than a placeholder or test domain.',
    };
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: 'Disposable or temporary email addresses are not supported. Please use your real email.',
    };
  }

  return {
    valid: true,
    normalizedEmail: normalized,
    domain,
  };
}

async function checkDomainMailRecords(domain: string): Promise<CachedDnsCheck> {
  const now = Date.now();
  const cached = domainDnsCache.get(domain);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const saveCache = (entry: Omit<CachedDnsCheck, 'expiresAt'>): CachedDnsCheck => {
    if (domainDnsCache.size >= DNS_CACHE_MAX_ENTRIES) {
      const oldestKey = domainDnsCache.keys().next().value;
      if (oldestKey) domainDnsCache.delete(oldestKey);
    }
    const fullEntry: CachedDnsCheck = {
      ...entry,
      expiresAt: now + DNS_CACHE_TTL_MS,
    };
    domainDnsCache.set(domain, fullEntry);
    return fullEntry;
  };

  try {
    const mxRecords = await withTimeout(dns.resolveMx(domain), DNS_TIMEOUT_MS);
    // RFC 7505: A Null MX record has exchange "." and means
    // the domain explicitly does not accept incoming email.
    const hasNullMx = mxRecords.some(
      (rec) => rec.exchange.trim() === '.'
    );

    if (hasNullMx) {
      return saveCache({
        ok: false,
        dnsVerified: true,
        error: `The domain "${domain}" does not accept incoming email. Please use an active email address.`,
      });
    }

    const activeMx = mxRecords.filter(
      (rec) =>
        typeof rec.exchange === 'string' &&
        rec.exchange.trim() !== ''
    );

    if (activeMx.length > 0) {
      return saveCache({ ok: true, dnsVerified: true });
    }

    // No usable MX records: RFC 5321 fallback to A / AAAA records.
    const [v4, v6] = await Promise.allSettled([
      withTimeout(dns.resolve4(domain), DNS_TIMEOUT_MS),
      withTimeout(dns.resolve6(domain), DNS_TIMEOUT_MS),
    ]);

    const hasV4 = v4.status === 'fulfilled' && v4.value.length > 0;
    const hasV6 = v6.status === 'fulfilled' && v6.value.length > 0;

    if (hasV4 || hasV6) {
      return saveCache({ ok: true, dnsVerified: true });
    }

    return saveCache({
      ok: false,
      dnsVerified: true,
      error: `No mail server found for "${domain}". Please use a valid email address.`,
    });

  } catch (err: any) {
    const code = String(err?.code || '');

    if (code === 'ENOTFOUND') {
      return saveCache({
        ok: false,
        dnsVerified: true,
        error: `The email domain "${domain}" does not exist. Please check for typos.`,
      });
    }

    if (code === 'ENODATA') {
      // RFC 5321 fallback: if no MX record exists, check if domain resolves to A / AAAA records
      try {
        const [v4, v6] = await Promise.allSettled([
          withTimeout(dns.resolve4(domain), DNS_TIMEOUT_MS),
          withTimeout(dns.resolve6(domain), DNS_TIMEOUT_MS),
        ]);
        const hasV4 = v4.status === 'fulfilled' && v4.value.length > 0;
        const hasV6 = v6.status === 'fulfilled' && v6.value.length > 0;
        if (hasV4 || hasV6) {
          return saveCache({ ok: true, dnsVerified: true });
        }
        return saveCache({
          ok: false,
          dnsVerified: true,
          error: `No mail server found for "${domain}". Please use a valid email address.`,
        });
      } catch {
        return saveCache({
          ok: false,
          dnsVerified: true,
          error: `No mail server found for "${domain}". Please use a valid email address.`,
        });
      }
    }

    // Transient DNS/network failure (e.g. offline test environment or DNS timeout):
    // Do not poison cache or falsely reject valid domains when DNS is unreachable.
    return {
      ok: true,
      dnsVerified: false,
      expiresAt: 0,
    };
  }
}

export async function verifyEmailDomainExists(rawEmail: string): Promise<EmailVerificationResult> {
  const format = validateEmailFormat(rawEmail);
  if (!format.valid) {
    return {
      ...format,
      dnsVerified: false,
    };
  }

  const dnsCheck = await checkDomainMailRecords(format.domain);
  if (!dnsCheck.ok) {
    return {
      valid: false,
      normalizedEmail: format.normalizedEmail,
      domain: format.domain,
      dnsVerified: dnsCheck.dnsVerified,
      error: dnsCheck.error || `The email domain "${format.domain}" cannot receive email.`,
    };
  }

  return {
    valid: true,
    normalizedEmail: format.normalizedEmail,
    domain: format.domain,
    dnsVerified: dnsCheck.dnsVerified,
  };
}
