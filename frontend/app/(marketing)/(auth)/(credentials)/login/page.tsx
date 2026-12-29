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
import { GoogleSignIn } from "../google-sign-in";
import { LoginBody } from "@/hooks/zod/authentication-management/authentication-management";
import { isAccountSuspendedError, isEmailNotVerifiedError, loginErrorMessage, resendVerificationErrorMessage } from "@/lib/login-error";
import { REGISTRATION_PAUSED_MESSAGE } from "@/lib/register-error";
import { PLAY_ROUTE } from "@/lib/app-routes";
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
const ACCOUNT_EXISTS_MESSAGE = "You already have an account with this email. Log in with your password.";
const REGISTRATION_PAUSED_ERROR_CODE = "registration_paused";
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
        router.push(returnTo ?? PLAY_ROUTE);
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
        router.push(returnTo ?? PLAY_ROUTE);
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
        <div className="auth-step">
          <div className="w-full text-center">
            <h1 className="auth-title">
              Two-step sign-in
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
              <label htmlFor="two-factor-code-input" className="auth-label mb-1.5 block">
                Code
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
        </div>
      ) : (
        <>
          <h1 className="auth-title">Welcome back</h1>

          <GoogleSignIn returnTo={returnTo} />

          <Form {...form}>
        <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="auth-form">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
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
                  <FormLabel className="auth-label">
                    Password
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="auth-remember">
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
                        className="auth-checkbox"
                      />
                    </FormControl>
                    <FormLabel htmlFor="remember-me" className="cursor-pointer text-sm font-semibold text-muted-foreground">
                      Remember me
                    </FormLabel>
                  </FormItem>
                )}
              />
              <Link href="/forgot-password" className="auth-link">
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
                <p>Open the link we sent to your email first.</p>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-[13px]"
                  disabled={isResending}
                  onClick={() => resendVerification({ data: { email: unverifiedEmail } })}
                >
                  {isResending ? "Sending..." : "Send the email again"}
                </Button>
              </div>
            ) : null}
        </form>
      </Form>

        </>
      )}
    </>
  );
}
