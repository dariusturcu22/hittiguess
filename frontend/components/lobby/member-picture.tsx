import { ResultAvatar } from "@/components/results/result-avatar";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { memberColorClass, memberName, memberNumber } from "@/lib/lobby-model";

export function MemberPicture({ member, className }: { member: MemberDTO; className?: string }) {
  return (
    <ResultAvatar
      row={{ name: memberName(member), avatarUrl: member.avatarUrl, colorIndex: memberNumber(member) }}
      colorClassName={memberColorClass(member)}
      className={className}
    />
  );
}
