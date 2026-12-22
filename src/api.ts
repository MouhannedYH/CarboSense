export type ApiTenant = { id: string; name: string; country: string; role: string | null };
export type ApiUser = { id: string; email: string; full_name: string; is_platform_admin: boolean; email_verified: boolean };
export type RegistrationResult = {
  message: string;
  email: string;
  tenant_id: string;
  verification_expires_minutes: number;
};

export type AuthResult = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: ApiUser;
  tenant: ApiTenant | null;
};

const SESSION_KEY = "carbosense-api-session";

async function postJson<T>(path: string, payload: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("The CarboSense API is not reachable. Start the backend on port 8000 and try again.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof body === "object" && body !== null && "detail" in body
      ? (body as { detail: unknown }).detail
      : null;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${response.status}).`);
  }
  return body as T;
}

export async function registerCompany(payload: {
  email: string;
  password: string;
  full_name: string;
  company_name: string;
  country: string;
}): Promise<RegistrationResult> {
  return postJson<RegistrationResult>("/auth/register", payload);
}

export async function loginCompany(payload: { email: string; password: string }): Promise<AuthResult> {
  const result = await postJson<AuthResult>("/auth/login", payload);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(result));
  return result;
}

export async function sendVerificationCode(email: string): Promise<{ message: string }> {
  return postJson<{ message: string }>("/auth/email/verification/send", { email });
}

export async function verifyEmail(email: string, code: string): Promise<{ message: string }> {
  return postJson<{ message: string }>("/auth/email/verification/verify", { email, code });
}

export function clearApiSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
