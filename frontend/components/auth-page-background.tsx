type AuthPageBackgroundProps = {
  primaryClassName: string;
  secondaryClassName: string;
};

export function AuthPageBackground({
  primaryClassName,
  secondaryClassName,
}: AuthPageBackgroundProps) {
  return (
    <>
      <div
        className={`absolute -top-[180px] -right-40 size-[560px] rounded-full pointer-events-none ${primaryClassName}`}
      />
      <div
        className={`absolute -bottom-[220px] -left-40 size-[480px] rotate-[18deg] pointer-events-none ${secondaryClassName}`}
      />
    </>
  );
}
