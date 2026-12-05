import { cn } from "@/lib/utils";
export function Atmosphere({
  id,
  className,
  position = "center",
  priority = false,
}: {
  id: string;
  className?: string;
  position?: string;
  priority?: boolean;
}) {
  return (
    <img
      alt=""
      src={id === "story-still" ? "/runway.webp" : `/images/landing/${id}.webp`}
      loading={priority ? "eager" : "lazy"}
      draggable={false}
      className={cn("block h-full w-full object-cover", className)}
      style={{ objectPosition: position }}
    />
  );
}
