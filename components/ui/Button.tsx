import clsx from "clsx";
import { forwardRef } from "react";

// Boutons standard. primary = action principale (marine) ; accent = action de saisie (or) ;
// secondary = action neutre ; ghost = action discrète ; danger = suppression.
type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-surface hover:bg-gray-800 border border-ink",
  accent: "bg-accent-strong text-white hover:bg-ink border border-accent-strong",
  secondary: "bg-surface text-ink border border-gray-300 hover:bg-gray-50",
  ghost: "text-muted hover:text-ink hover:bg-gray-50 border border-transparent",
  danger: "bg-negative text-white hover:opacity-90 border border-negative",
};
const SIZES: Record<Size, string> = { sm: "text-sm px-3 py-1.5 min-h-[36px]", md: "text-sm px-4 py-2 min-h-[40px]" };

export const buttonClass = (variant: Variant = "secondary", size: Size = "sm", extra?: string) =>
  clsx("inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none", VARIANTS[variant], SIZES[size], extra);

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };

const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = "secondary", size = "sm", className, type = "button", ...rest }, ref) {
  return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest} />;
});
export default Button;
