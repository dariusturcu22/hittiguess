import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface AccountRowTextProps {
  icon: LucideIcon;
  title: string;
  detail: string;
  detailId?: string;
}

export function AccountRowText({ icon: Icon, title, detail, detailId }: AccountRowTextProps) {
  return (
    <>
      <Icon className="set-row-icon" aria-hidden="true" />
      <span className="set-row-text">
        {title}
        <small id={detailId}>{detail}</small>
      </span>
    </>
  );
}

interface AccountRowProps {
  icon: LucideIcon;
  title: string;
  detail: string;
  children: ReactNode;
}

export function AccountRow({ icon, title, detail, children }: AccountRowProps) {
  return (
    <div className="set-row">
      <AccountRowText icon={icon} title={title} detail={detail} />
      {children}
    </div>
  );
}
