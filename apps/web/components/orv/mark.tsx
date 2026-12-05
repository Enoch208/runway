import { Navigation2 } from "lucide-react";
export function OrvaneMark({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Navigation2
      aria-hidden
      size={size}
      strokeWidth={2.5}
      className={`rotate-45 text-primary ${className}`}
    />
  );
}
