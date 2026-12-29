"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";

import { Button } from "@/components/shadcn/button";
import { GoogleSignIn } from "../google-sign-in";
import { Input } from "@/components/shadcn/input";
import { PasswordInput } from "@/components/password-input";
import { BrowserSupportNotice } from "@/components/browser-support-notice";
import { registerErrorMessage } from "@/lib/register-error";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { useRegister } from "@/hooks/generated/authentication-management/authentication-management";
import {
  RegisterBody,
  registerBodyUsernameMax,
  registerBodyUsernameMin,
} from "@/hooks/zod/authentication-management/authentication-management";
import { safeReturnToPath } from "@/lib/return-to";
import { useRouter, useSearchParams } from "next/navigation";

const USERNAME_LENGTH_MESSAGE = `Use ${registerBodyUsernameMin} to ${registerBodyUsernameMax} characters.`;

const RegisterFormSchema = RegisterBody
  .extend({
    username: z
      .string()
      .min(registerBodyUsernameMin, USERNAME_LENGTH_MESSAGE)
      .max(registerBodyUsernameMax, USERNAME_LENGTH_MESSAGE),
    confirmPassword: z.string(),
    acceptedTerms: z.boolean().refine((accepted) => accepted, {
      message: "Confirm that you are at least 16 and accept the Terms and Privacy Policy",
    }),
  })
  .refine((formData) => formData.password === formData.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type RegisterFormValues = z.infer<typeof RegisterFormSchema>;

const AUTH_INPUT_CLASSES = "pub-input";

function ReturnToCapture({ onCapture }: { onCapture: (returnTo: string | null) => void }) {
  const searchParams = useSearchParams();

  useEffect(() => {
    onCapture(safeReturnToPath(searchParams.get("returnTo")));
  }, [searchParams, onCapture]);

  return null;
}

export default function RegisterPage() {
  const router = useRouter();
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const { mutate, isPending } = useRegister({
    mutation: {
      onSuccess: () => {
        toast.success("Open the link we sent to your email, then log in.");
        // Registration issues no session, so route to login instead of an auth-guarded page.
        router.push(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login");
      },
      onError: (error: unknown) => {
        toast.error(registerErrorMessage(error));
      },
    },
  });

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
    defaultValues: {
      username: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptedTerms: false,
    },
  });

  function onSubmit(values: RegisterFormValues) {
    mutate({
      data: {
        username: values.username,
        email: values.email,
        password: values.password,
        acceptedTerms: values.acceptedTerms,
      },
    });
  }

  return (
    <>
      <Suspense fallback={null}>
        <ReturnToCapture onCapture={setReturnTo} />
      </Suspense>
      <h1 className="auth-title">Sign up</h1>

      <GoogleSignIn returnTo={returnTo} />

      <BrowserSupportNotice />

      <Form {...form}>
        <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="auth-form">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Name
                  </FormLabel>
                  <FormControl>
                    <Input autoComplete="name" placeholder={`${registerBodyUsernameMin} to ${registerBodyUsernameMax} characters`} className={AUTH_INPUT_CLASSES} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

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

            <div className="auth-password-pair">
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
                      autoComplete="new-password"
                      placeholder="••••••••"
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
              name="confirmPassword"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Repeat it
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            </div>

            <FormField
              control={form.control}
              name="acceptedTerms"
              render={({ field }) => (
                <FormItem className="gap-2">
                  <div className="flex items-center gap-3">
                    <FormControl>
                      <input
                        id="register-accept-terms"
                        type="checkbox"
                        checked={field.value}
                        onChange={(event) => field.onChange(event.target.checked)}
                        className="auth-checkbox auth-checkbox-native"
                      />
                    </FormControl>
                    <FormLabel
                      htmlFor="register-accept-terms"
                      className="block text-[13px] font-medium leading-snug text-muted-foreground"
                    >
                      I am at least 16 and accept the{" "}
                      <Link href="/terms" className="auth-link">
                        Terms of Service
                      </Link>{" "}
                      and{" "}
                      <Link href="/privacy" className="auth-link">
                        Privacy Policy
                      </Link>
                      .
                    </FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button className="pub-btn pub-btn-primary pub-btn-wide auth-submit" type="submit" disabled={isPending}>
              {isPending ? "Creating account..." : "Create account"}
            </Button>
        </form>
      </Form>

    </>
  );
}
