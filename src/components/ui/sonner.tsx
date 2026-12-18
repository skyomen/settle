import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Pele RV-F4B: o toast é uma surface elevada com hairline e cantos da casa; o de
// sucesso confirma em mint (positive) e o de erro fala em coral (negative), sempre
// só no ícone: o corpo continua neutro para não gritar. A posição (bottom-center,
// erguida) é decidida no App.tsx e continua fora do caminho dos cliques.
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-card group-[.toaster]:text-foreground group-[.toaster]:rounded-xl group-[.toaster]:border group-[.toaster]:border-border group-[.toaster]:shadow-elevated",
          title: "group-[.toast]:txt-corpo group-[.toast]:font-medium",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:!rounded-full group-[.toast]:!bg-primary group-[.toast]:!text-primary-foreground group-[.toast]:!font-semibold",
          cancelButton:
            "group-[.toast]:!rounded-full group-[.toast]:!bg-muted group-[.toast]:!text-muted-foreground",
          success: "[&_[data-icon]]:text-positive",
          error: "[&_[data-icon]]:text-negative",
          warning: "[&_[data-icon]]:text-warning-fg",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
