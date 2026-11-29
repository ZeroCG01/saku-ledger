import Image from "next/image";

interface BrandLogoProps {
  size?: number;
  framed?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 36,
  framed = true,
  className = "",
}: BrandLogoProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 bg-[#F7F5F0] ${
        framed ? "border border-[#D8D1C4]" : ""
      } ${className}`}
    >
      <Image
        src="/logo-sakuledger.png"
        alt="Logo SakuLedger"
        width={size}
        height={size}
        priority
        className="w-full h-full object-contain"
      />
    </span>
  );
}
