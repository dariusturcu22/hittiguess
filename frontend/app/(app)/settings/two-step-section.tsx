"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Shield } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import {
  useConfirmTwoFactor,
  useDisableTwoFactor,
  useSetupTwoFactor,
} from "@/hooks/generated/authentication-management/authentication-management";
import {
  getGetCurrentUserQueryKey,
  useGetCurrentUser,
} from "@/hooks/generated/user-management/user-management";
import type { TwoFactorSetupResponse } from "@/hooks/models/twoFactorSetupResponse";
import { useIsMobile } from "@/hooks/use-mobile";
import { extractErrorMessage } from "@/lib/extract-error-message";

const QR_CODE_WIDTH = 192;
const QR_CODE_MARGIN = 1;
const SECRET_KEY_GROUP_SIZE = 4;
const SETUP_START_ERROR = "Couldn't start setup.";
const SETUP_EMPTY_CODE_ERROR = "Enter the code from your app.";
const SETUP_CONFIRM_ERROR = "That code didn't work.";
const DISABLE_ERROR = "Couldn't turn it off.";
const BACKUP_CODES_FILENAME = "hittiguess-backup-codes.txt";

function formatSecretKey(secret: string): string {
  return secret.match(new RegExp(`.{1,${SECRET_KEY_GROUP_SIZE}}`, "g"))?.join(" ") ?? secret;
}

export function TwoStepSection() {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { data: currentUser } = useGetCurrentUser();
  const setup2faMutation = useSetupTwoFactor();
  const confirm2faMutation = useConfirmTwoFactor();
  const disable2faMutation = useDisableTwoFactor();

  const isTwoFactorEnabled = Boolean(currentUser?.twoFactorEnabled);

  const [isSettingUp2fa, setIsSettingUp2fa] = React.useState(false);
  const [setupData, setSetupData] = React.useState<TwoFactorSetupResponse | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = React.useState<string | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = React.useState("");
  const [setupErrorMessage, setSetupErrorMessage] = React.useState<string | null>(null);
  const [backupCodes, setBackupCodes] = React.useState<string[] | null>(null);

  const [isDisableDialogOpen, setIsDisableDialogOpen] = React.useState(false);
  const [disablePasswordInput, setDisablePasswordInput] = React.useState("");
  const [disableCodeInput, setDisableCodeInput] = React.useState("");
  const [disableErrorMessage, setDisableErrorMessage] = React.useState<string | null>(null);

  function closeSetup() {
    setIsSettingUp2fa(false);
    setSetupData(null);
    setQrCodeDataUrl(null);
    setTotpConfirmCode("");
    setSetupErrorMessage(null);
  }

  function handleStart2faSetup() {
    setSetupErrorMessage(null);
    setup2faMutation.mutate(undefined, {
      onSuccess: async (response) => {
        setSetupData(response);
        if (response.provisioningUri) {
          try {
            const dataUrl = await QRCode.toDataURL(response.provisioningUri, {
              margin: QR_CODE_MARGIN,
              width: QR_CODE_WIDTH,
            });
            setQrCodeDataUrl(dataUrl);
          } catch {
            setQrCodeDataUrl(null);
          }
        } else {
          setQrCodeDataUrl(null);
        }
        setIsSettingUp2fa(true);
      },
      onError: (error) => {
        const message = extractErrorMessage(error, SETUP_START_ERROR);
        toast.error(message);
      },
    });
  }

  function handleConfirm2faSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSetupErrorMessage(null);

    const trimmedCode = totpConfirmCode.trim();
    if (!trimmedCode) {
      setSetupErrorMessage(SETUP_EMPTY_CODE_ERROR);
      return;
    }

    confirm2faMutation.mutate(
      { data: { code: trimmedCode } },
      {
        onSuccess: (response) => {
          closeSetup();
          setBackupCodes(response.backupCodes ?? []);
          void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
          toast.success("Two-step sign-in is on");
        },
        onError: (error) => {
          const message = extractErrorMessage(error, SETUP_CONFIRM_ERROR);
          setSetupErrorMessage(message);
          toast.error(message);
        },
      },
    );
  }

  function handleCopyBackupCodes() {
    if (!backupCodes || backupCodes.length === 0) return;
    void navigator.clipboard.writeText(backupCodes.join("\n"));
    toast.success("Codes copied");
  }

  function handleDownloadBackupCodes() {
    if (!backupCodes || backupCodes.length === 0) return;
    const content = `Hittiguess Two-Factor Backup Codes\nGenerated: ${new Date().toISOString()}\n\nEach code can be used once if you lose access to your authenticator app:\n\n${backupCodes.join("\n")}\n`;
    const blob = new Blob([content], { type: "text/plain" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = BACKUP_CODES_FILENAME;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
    toast.success("Codes downloaded");
  }

  function handleConfirmDisable2fa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDisableErrorMessage(null);

    const trimmedPassword = disablePasswordInput.trim();
    const trimmedCode = disableCodeInput.trim();

    if (!trimmedPassword && !trimmedCode) {
      setDisableErrorMessage("Enter your password or a code.");
      return;
    }

    disable2faMutation.mutate(
      {
        data: {
          currentPassword: trimmedPassword || undefined,
          code: trimmedCode || undefined,
        },
      },
      {
        onSuccess: () => {
          setIsDisableDialogOpen(false);
          setDisablePasswordInput("");
          setDisableCodeInput("");
          void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
          toast.success("Two-step sign-in is off");
        },
        onError: (error) => {
          setDisableErrorMessage(extractErrorMessage(error, DISABLE_ERROR));
        },
      },
    );
  }

  const setupTitle = isMobile ? "Two-step sign-in" : "Set up two-step sign-in";
  const backupCodesTitle = isMobile ? "Backup codes" : "Save your backup codes";
  const disableTitle = isMobile ? "Turn it off?" : "Turn off two-step sign-in?";

  return (
    <section className="set-seat set-two-step" aria-label="Two-step sign-in">
      <span className="set-disc set-disc-two-step">
        <Shield className="set-disc-icon" aria-hidden="true" />
        <span className={`set-badge ${isTwoFactorEnabled ? "is-on" : ""}`}>
          {isTwoFactorEnabled ? "On" : "Off"}
        </span>
      </span>
      <span className="set-seat-label">Two-step sign-in</span>
      {isTwoFactorEnabled ? (
        <button
          type="button"
          onClick={() => {
            setDisableErrorMessage(null);
            setDisablePasswordInput("");
            setDisableCodeInput("");
            setIsDisableDialogOpen(true);
          }}
          className="lib-btn lib-btn-secondary set-seat-btn"
        >
          Turn off
        </button>
      ) : (
        <button
          type="button"
          onClick={handleStart2faSetup}
          disabled={setup2faMutation.isPending}
          className="lib-btn lib-btn-secondary set-seat-btn"
        >
          {setup2faMutation.isPending ? "Starting..." : "Set up"}
        </button>
      )}

      <ModalSurface
        open={isSettingUp2fa}
        onOpenChange={(isOpen) => {
          if (isOpen) return;
          if (confirm2faMutation.isPending) return;
          closeSetup();
        }}
        title={setupTitle}
        width={480}
      >
        <p className="lib-dialog-text set-prose">
          Scan this with an authenticator app.
        </p>

        {qrCodeDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrCodeDataUrl}
            alt="Two-factor authentication QR code"
            className="set-qr"
          />
        ) : (
          <div className="set-qr set-qr-loading">Loading...</div>
        )}

        <div className="lib-label">
          Or type this key
          <div className="set-key-row">
            <span className="lib-field set-key-field">
              <span className="set-key-text">{formatSecretKey(setupData?.secret ?? "")}</span>
            </span>
            <button
              type="button"
              aria-label="Copy key"
              onClick={() => {
                void navigator.clipboard.writeText(setupData?.secret ?? "");
                toast.success("Key copied");
              }}
              className="lib-icon-btn"
            >
              <Copy className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <form method="post" onSubmit={handleConfirm2faSetup} noValidate className="set-dialog-form">
          {setupErrorMessage ? (
            <p id="totp-confirm-error" role="alert" className="set-dialog-error">
              {setupErrorMessage}
            </p>
          ) : null}
          <label htmlFor="totp-confirm-code-input" className="lib-label">
            6-digit code
            <span className="lib-field set-text-field">
              <input
                id="totp-confirm-code-input"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                maxLength={6}
                value={totpConfirmCode}
                onChange={(event) => setTotpConfirmCode(event.target.value)}
                aria-invalid={Boolean(setupErrorMessage)}
                aria-describedby={setupErrorMessage ? "totp-confirm-error" : undefined}
              />
            </span>
          </label>
          <div className="lib-dialog-actions">
            <button
              type="button"
              disabled={confirm2faMutation.isPending}
              onClick={closeSetup}
              className="lib-btn lib-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={confirm2faMutation.isPending}
              className="lib-btn lib-btn-primary"
            >
              {confirm2faMutation.isPending ? "Checking..." : "Turn on"}
            </button>
          </div>
        </form>
      </ModalSurface>

      <ModalSurface
        open={backupCodes !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setBackupCodes(null);
        }}
        title={backupCodesTitle}
        width={480}
      >
        <p className="lib-dialog-text set-prose">
          Each code works once if you lose your phone. You see them only now.
        </p>
        <div className="set-codes">
          {(backupCodes ?? []).map((code) => (
            <span key={code} className="set-code">
              {code}
            </span>
          ))}
        </div>
        <div className="lib-dialog-actions set-codes-actions">
          <button
            type="button"
            onClick={handleCopyBackupCodes}
            className="lib-btn lib-btn-secondary lib-btn-grow"
          >
            <Copy className="size-[18px]" aria-hidden="true" />
            Copy
          </button>
          <button
            type="button"
            onClick={handleDownloadBackupCodes}
            className="lib-btn lib-btn-secondary lib-btn-grow"
          >
            <Download className="size-[18px]" aria-hidden="true" />
            Download
          </button>
          <button
            type="button"
            onClick={() => setBackupCodes(null)}
            className="lib-btn lib-btn-primary lib-btn-grow"
          >
            Done
          </button>
        </div>
      </ModalSurface>

      <ModalSurface
        open={isDisableDialogOpen}
        onOpenChange={(isOpen) => {
          if (isOpen || !disable2faMutation.isPending) setIsDisableDialogOpen(isOpen);
        }}
        title={disableTitle}
        width={384}
      >
        <p className="lib-dialog-text set-prose">Enter your password or a code.</p>
        <form method="post" onSubmit={handleConfirmDisable2fa} noValidate className="set-dialog-form">
          {disableErrorMessage ? (
            <p id="disable-2fa-error" role="alert" className="set-dialog-error">
              {disableErrorMessage}
            </p>
          ) : null}
          <label htmlFor="disable-password-input" className="lib-label">
            Password
            <span className="lib-field set-text-field">
              <input
                id="disable-password-input"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                value={disablePasswordInput}
                onChange={(event) => setDisablePasswordInput(event.target.value)}
                placeholder="Current password"
                aria-invalid={Boolean(disableErrorMessage)}
                aria-describedby={disableErrorMessage ? "disable-2fa-error" : undefined}
              />
            </span>
          </label>
          <label htmlFor="disable-code-input" className="lib-label">
            Code
            <span className="lib-field set-text-field">
              <input
                id="disable-code-input"
                name="code"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                value={disableCodeInput}
                onChange={(event) => setDisableCodeInput(event.target.value)}
                placeholder="App or backup code"
                aria-invalid={Boolean(disableErrorMessage)}
                aria-describedby={disableErrorMessage ? "disable-2fa-error" : undefined}
              />
            </span>
          </label>
          <div className="lib-dialog-actions">
            <button
              type="button"
              disabled={disable2faMutation.isPending}
              onClick={() => setIsDisableDialogOpen(false)}
              className="lib-btn lib-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disable2faMutation.isPending}
              className="lib-btn lib-btn-danger-solid"
            >
              {disable2faMutation.isPending ? "Turning off..." : "Turn off"}
            </button>
          </div>
        </form>
      </ModalSurface>
    </section>
  );
}
