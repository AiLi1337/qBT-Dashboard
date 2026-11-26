import { cn } from "cn"

export interface BrandLogoProps {
  size?: "sm" | "md" | "lg"
  className?: string
}

const CONTAINER_CLASSES: Record<
  NonNullable<BrandLogoProps["size"]>,
  string
> = {
  sm: "size-8 rounded-lg",
  md: "size-10 rounded-xl",
  lg: "size-11 rounded-xl",
}

const ICON_CLASSES: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "size-4",
  md: "size-5",
  lg: "size-5",
}

export function BrandLogo({ size = "sm", className }: BrandLogoProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center border border-border bg-background text-foreground shadow-2xs select-none",
        CONTAINER_CLASSES[size],
        className
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={ICON_CLASSES[size]}
      >
        <path
          d="M5.2 10.6A7 7 0 0 1 16.9 6.9"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M15.6 4.4L17.4 7.1L14.2 7.8"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18.8 13.4A7 7 0 0 1 7.1 17.1"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M8.4 19.6L6.6 16.9L9.8 16.2"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
      </svg>
    </span>
  )
}
