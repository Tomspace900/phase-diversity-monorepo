import React from "react";
import { Field, PanelHeader } from "@/components/kit";
import { useSetup } from "@/contexts/SetupContext";
import { fieldLabel, fieldProps, type FieldId } from "@/lib/setupFields";
import { cn } from "@/lib/utils";

export const Section: React.FC<{
  title: string;
  side?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, side, children }) => (
  <section className="border-border border-t pb-2.5 first:border-t-0">
    <PanelHeader title={title}>{side}</PanelHeader>
    <div className="px-4">{children}</div>
  </section>
);

export const Note: React.FC<{ tone?: "error"; children: React.ReactNode }> = ({
  tone,
  children,
}) => (
  <p
    className={cn(
      "pb-1.5 text-[12px] leading-[17px]",
      tone === "error" ? "text-error" : "text-muted-foreground"
    )}
  >
    {children}
  </p>
);

/** One value of the setup, with its bounds and its unit: see the table of lib/setupFields */
export const SetupField: React.FC<
  { id: FieldId } & Partial<
    Pick<
      React.ComponentProps<typeof Field>,
      "label" | "unit" | "title" | "disabled" | "className" | "inputClassName"
    >
  >
> = ({ id, ...props }) => {
  const { check, edit, units } = useSetup();
  if (!check) return null;
  const { text, refused, error, note } = check.field(id);
  const shown = !props.disabled;
  return (
    <>
      <Field
        {...fieldProps(id, units)}
        aria-label={fieldLabel(id)}
        {...props}
        value={text}
        onChange={(value) => edit(id, value)}
        error={shown ? (refused ?? error) : undefined}
      />
      {shown && note && <Note>{note}</Note>}
    </>
  );
};
