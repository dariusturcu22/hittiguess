"use client";

import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { PasswordInput } from "@/components/password-input";
import { Checkbox } from "@/components/shadcn/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import {
  useLogin,
  useResendVerification,
  useVerifyTwoFactor,
} from "@/hooks/generated/authentication-management/authentication-management";
import { useSignInSuspended } from "@/hooks/generated/suspended-account-data/suspended-account-data";
import { SuspendedAccountPanel, type SuspendedAccess } from "./suspended-account-panel";
import { LoginBody } from "@/hooks/zod/authentication-management/authentication-management";
import { isAccountSuspendedError, isEmailNotVerifiedError, loginErrorMessage, resendVerificationErrorMessage } from "@/lib/login-error";
import { safeReturnToPath } from "@/lib/return-to";
import { useRouter, useSearchParams } from "next/navigation";
import { clearGuestRestoreToken } from "@/hooks/use-guest-join";

const LoginFormSchema = LoginBody;

type LoginFormValues = z.infer<typeof LoginFormSchema>;

const AUTH_INPUT_CLASSES = "pub-input";

const TWO_FACTOR_PENDING_TOKEN_FRAGMENT_PARAMETER = "twoFactorPendingToken";
const ACCOUNT_DATA_TOKEN_FRAGMENT_PARAMETER = "accountDataToken";
const SUSPENDED_TWO_FACTOR_FRAGMENT_PARAMETER = "suspendedTwoFactorToken";
const FRAGMENT_PREFIX_LENGTH = "#".length;

const ACCOUNT_EXISTS_ERROR_CODE = "account_exists";
const ACCOUNT_EXISTS_MESSAGE = "An account with this email already exists. Log in with your password instead.";
const REGISTRATION_PAUSED_ERROR_CODE = "registration_paused";
const REGISTRATION_PAUSED_MESSAGE = "New sign-ups are paused during high demand. Please check back soon.";
const ACCOUNT_SUSPENDED_ERROR_CODE = "account_suspended";
const ACCOUNT_SUSPENDED_MESSAGE = "This account is suspended.";
const GOOGLE_SIGN_IN_FAILED_MESSAGE = "Google sign-in failed. Try again or use email and password.";
const OAUTH_ERROR_TOAST_ID = "oauth-sign-in-error";
const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  [ACCOUNT_EXISTS_ERROR_CODE]: ACCOUNT_EXISTS_MESSAGE,
  [REGISTRATION_PAUSED_ERROR_CODE]: REGISTRATION_PAUSED_MESSAGE,
  [ACCOUNT_SUSPENDED_ERROR_CODE]: ACCOUNT_SUSPENDED_MESSAGE,
};

function OAuthErrorToast() {
  const searchParams = useSearchParams();

  useEffect(() => {
    const error = searchParams.get("error");
    if (error) {
      const message = OAUTH_ERROR_MESSAGES[error] ?? GOOGLE_SIGN_IN_FAILED_MESSAGE;
      toast.error(message, { id: OAUTH_ERROR_TOAST_ID });
    }
  }, [searchParams]);

  return null;
}

function ReturnToCapture({ onCapture }: { onCapture: (returnTo: string | null) => void }) {
  const searchParams = useSearchParams();

  useEffect(() => {
    onCapture(safeReturnToPath(searchParams.get("returnTo")));
  }, [searchParams, onCapture]);

  return null;
}

function TwoFactorHandoffCapture({ onCapture }: { onCapture: (pendingToken: string) => void }) {
  useEffect(() => {
    const fragmentParameters = new URLSearchParams(window.location.hash.slice(FRAGMENT_PREFIX_LENGTH));
    const pendingToken = fragmentParameters.get(TWO_FACTOR_PENDING_TOKEN_FRAGMENT_PARAMETER);
    if (!pendingToken) {
      return;
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    onCapture(pendingToken);
  }, [onCapture]);

  return null;
}

// A Google sign-in by a suspended account hands its proof over in the fragment.
function SuspendedHandoffCapture({ onCapture }: { onCapture: (access: SuspendedAccess) => void }) {
  useEffect(() => {
    const fragmentParameters = new URLSearchParams(window.location.hash.slice(FRAGMENT_PREFIX_LENGTH));
    const accountDataToken = fragmentParameters.get(ACCOUNT_DATA_TOKEN_FRAGMENT_PARAMETER);
    const twoFactorPendingToken = fragmentParameters.get(SUSPENDED_TWO_FACTOR_FRAGMENT_PARAMETER);
    if (!accountDataToken && !twoFactorPendingToken) {
      return;
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (accountDataToken) {
      onCapture({ accountDataToken });
    } else if (twoFactorPendingToken) {
      onCapture({ twoFactorPendingToken });
    }
  }, [onCapture]);

  return null;
}

function extractTwoFactorErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const errorResponse = (error as { response?: { data?: { message?: string } } }).response;
    if (errorResponse?.data?.message) {
      return errorResponse.data.message;
    }
  }
  return "Invalid verification code. Try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  const [twoFactorPendingToken, setTwoFactorPendingToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorErrorMessage, setTwoFactorErrorMessage] = useState<string | null>(null);

  const [suspendedCredentials, setSuspendedCredentials] = useState<{ email: string; password: string } | null>(null);
  const [suspendedAccess, setSuspendedAccess] = useState<SuspendedAccess | null>(null);
  const { mutate: signInSuspended, isPending: isSigningInSuspended } = useSignInSuspended({
    mutation: {
      onSuccess: ({ accountDataToken, twoFactorPendingToken }) => {
        if (accountDataToken) {
          setSuspendedAccess({ accountDataToken });
        } else if (twoFactorPendingToken) {
          setSuspendedAccess({ twoFactorPendingToken });
        }
        setSuspendedCredentials(null);
      },
      onError: (error) => toast.error(loginErrorMessage(error)),
    },
  });

  const { mutate, isPending } = useLogin({
    mutation: {
      onSuccess: (response) => {
        const responseData = response as { twoFactorRequired?: boolean; pendingToken?: string };
        if (responseData?.twoFactorRequired && responseData.pendingToken) {
          setTwoFactorPendingToken(responseData.pendingToken);
          setTwoFactorCode("");
          setTwoFactorErrorMessage(null);
          return;
        }
        clearGuestRestoreToken();
        router.push(returnTo ?? "/playlists");
      },
      onError: (error, variables) => {
        setUnverifiedEmail(isEmailNotVerifiedError(error) ? variables.data.email : null);
        setSuspendedCredentials(
          isAccountSuspendedError(error)
            ? { email: variables.data.email, password: variables.data.password }
            : null,
        );
        toast.error(loginErrorMessage(error));
      },
    },
  });

  const { mutate: verifyTwoFactor, isPending: isVerifyingTwoFactor } = useVerifyTwoFactor({
    mutation: {
      onSuccess: () => {
        toast.success("Logged in successfully.");
        clearGuestRestoreToken();
        router.push(returnTo ?? "/playlists");
      },
      onError: (error) => {
        const message = extractTwoFactorErrorMessage(error);
        setTwoFactorErrorMessage(message);
        toast.error(message);
      },
    },
  });

  const { mutate: resendVerification, isPending: isResending } = useResendVerification({
    mutation: {
      onSuccess: () => {
        toast.success("If that account still needs verifying, a new link is on its way.");
      },
      onError: (error) => {
        toast.error(resendVerificationErrorMessage(error));
      },
    },
  });

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
  });

  function onSubmit(values: LoginFormValues) {
    setUnverifiedEmail(null);
    setSuspendedCredentials(null);
    mutate({
      data: {
        email: values.email,
        password: values.password,
        rememberMe: values.rememberMe,
      },
    });
  }

  function handleVerifyTwoFactorSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedCode = twoFactorCode.trim();
    if (!trimmedCode) {
      const emptyError = "Please enter your authentication code or backup code.";
      setTwoFactorErrorMessage(emptyError);
      return;
    }
    if (!twoFactorPendingToken) {
      return;
    }

    setTwoFactorErrorMessage(null);
    verifyTwoFactor({
      data: {
        pendingToken: twoFactorPendingToken,
        code: trimmedCode,
      },
    });
  }

  return (
    <>
      <TwoFactorHandoffCapture onCapture={setTwoFactorPendingToken} />
      <SuspendedHandoffCapture onCapture={setSuspendedAccess} />
      <Suspense fallback={null}>
        <OAuthErrorToast />
        <ReturnToCapture onCapture={setReturnTo} />
      </Suspense>

      {suspendedAccess ? (
        <SuspendedAccountPanel access={suspendedAccess} onAccessChange={setSuspendedAccess} />
      ) : twoFactorPendingToken ? (
        <>
          <div className="w-full text-center">
            <h1 className="pub-h1 text-[28px]">
              Two-factor authentication
            </h1>
            <p className="pub-prose text-muted-foreground text-sm mt-2 mx-auto">
              Enter the 6-digit code from your authenticator app or an unused backup code.
            </p>
          </div>

          <form method="post" onSubmit={handleVerifyTwoFactorSubmit} className="w-full space-y-[18px]">
            {twoFactorErrorMessage && (
              <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs font-medium text-destructive">
                {twoFactorErrorMessage}
              </div>
            )}

            <div>
              <label htmlFor="two-factor-code-input" className="text-[13px] font-semibold text-muted-foreground block mb-1.5">
                Authentication or backup code
              </label>
              <Input
                id="two-factor-code-input"
                name="twoFactorCode"
                type="text"
                autoComplete="one-time-code"
                placeholder="123456 or backup code"
                autoFocus
                value={twoFactorCode}
                onChange={(event) => setTwoFactorCode(event.target.value)}
                className={AUTH_INPUT_CLASSES}
                disabled={isVerifyingTwoFactor}
              />
            </div>

            <Button type="submit" className="pub-btn pub-btn-primary pub-btn-wide auth-submit" disabled={isVerifyingTwoFactor || !twoFactorCode.trim()}>
              {isVerifyingTwoFactor ? "Verifying..." : "Verify and log in"}
            </Button>

            <Button
              type="button"
              variant="ghost"
              className="w-full text-xs text-muted-foreground"
              onClick={() => {
                setTwoFactorPendingToken(null);
                setTwoFactorCode("");
                setTwoFactorErrorMessage(null);
              }}
            >
              Back to login
            </Button>
          </form>
        </>
      ) : (
        <>
          <div className="w-full text-center">
            <h1 className="pub-h1 text-[28px]">
              Welcome back
            </h1>
            <p className="pub-prose text-muted-foreground text-sm mt-2 mx-auto">
              Log in to keep your streak alive.
            </p>
          </div>

          <Form {...form}>
        <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="w-full">
          <div className="space-y-[18px]">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="text-[13px] font-semibold text-muted-foreground">
                    Email
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="text-[13px] font-semibold text-muted-foreground">
                    Password
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="current-password"
                      placeholder="••••••••••"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex items-center justify-between gap-2 !mt-4 !mb-7">
              <FormField
                control={form.control}
                name="rememberMe"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-[9px]">
                    <FormControl>
                      <Checkbox
                        id="remember-me"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        className="size-[18px] rounded-[5px] border-2 border-border bg-background accent-primary"
                      />
                    </FormControl>
                    <FormLabel htmlFor="remember-me" className="!mt-0 text-[13px] font-normal text-muted-foreground cursor-pointer">
                      Remember me
                    </FormLabel>
                  </FormItem>
                )}
              />
              <Link href="/forgot-password" className="text-[13px] text-primary underline underline-offset-[3px]">
                Forgot password?
              </Link>
            </div>

            <Button type="submit" className="pub-btn pub-btn-primary pub-btn-wide auth-submit" disabled={isPending}>
              {isPending ? "Signing in..." : "Log in"}
            </Button>

            {suspendedCredentials ? (
              <div className="text-center text-[13px] text-muted-foreground" role="status">
                <p>This account is suspended.</p>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-[13px]"
                  disabled={isSigningInSuspended}
                  onClick={() => signInSuspended({ data: suspendedCredentials })}
                >
                  Download or delete my data
                </Button>
              </div>
            ) : null}

            {unverifiedEmail ? (
              <div className="text-center text-[13px] text-muted-foreground" role="status">
                <p>Your email isn&apos;t verified yet.</p>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-[13px]"
                  disabled={isResending}
                  onClick={() => resendVerification({ data: { email: unverifiedEmail } })}
                >
                  {isResending ? "Sending..." : "Resend verification email"}
                </Button>
              </div>
            ) : null}
          </div>
        </form>
      </Form>

      <div className="flex items-center gap-3 w-full mt-6">
        <div className="flex-1 h-0.5 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <div className="flex-1 h-0.5 bg-border" />
      </div>

      <Button asChild variant="outline" className="auth-google w-full mt-5">
        <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}/oauth2/authorization/google${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 256 262"
          >
            <path
              fill="#4285f4"
              d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027"
            />
            <path
              fill="#34a853"
              d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1"
            />
            <path
              fill="#fbbc05"
              d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z"
            />
            <path
              fill="#eb4335"
              d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251"
            />
          </svg>
          <span>Continue with Google</span>
        </a>
      </Button>
        </>
      )}
    </>
  );
}
