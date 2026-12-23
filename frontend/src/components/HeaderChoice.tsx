import { Segmented, type SegmentedProps } from "@/components/kit";

/** A choice of display of the header, with its name */
export const HeaderChoice = <T extends string>({
  title,
  ...props
}: Omit<SegmentedProps<T>, "bordered" | "className"> & { title: string }) => (
  <div title={title} className="flex shrink-0 items-center gap-2 text-[13px]">
    <span aria-hidden>{props.label}</span>
    <Segmented {...props} className="h-6" />
  </div>
);
