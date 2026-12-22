import React, { useRef, useState } from "react";
import { type ImperativePanelGroupHandle, Panel, PanelGroup } from "react-resizable-panels";
import {
  ActionBar,
  type ActionBarProps,
  Button,
  Checkbox,
  Colorbar,
  EmptyPanel,
  Field,
  KeyValue,
  MapFrame,
  PanelHeader,
  PixelResizeHandle,
  PythonCall,
  ResizeHandle,
  Segmented,
  SelectField,
  StatusTag,
  Stepper,
  TextButton,
} from "@/components/kit";
import { DIVERGING_COLORSCALE } from "@/lib/plotUtils";

const LOG = [
  "Starting minimisation process:",
  "Iteration:   1     Chi2: 764.0725459146183     Progress: 0.482998",
  "Iteration:   2     Chi2: 763.9169170534933     Progress: 0.000204",
  "Iteration:   3     Chi2: 763.9155093655814     Progress: 0.000002",
].join("\n");

const searchCall = (
  <PythonCall
    before="opt.phase = np.zeros(30)"
    name="opt.search_phase"
    args={[
      ["phase_flag", "True"],
      ["optax_flag", "True"],
      ["tolerance", "1e-5"],
    ]}
  />
);

const Section: React.FC<{ title: string; columns: number; children: React.ReactNode }> = ({
  title,
  columns,
  children,
}) => (
  <section className="border-rule border-t pt-3.5 pb-8">
    <h2 className="font-display mb-3.5 text-[20px] font-bold">{title}</h2>
    <div
      className="grid items-start gap-x-8 gap-y-6"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {children}
    </div>
  </section>
);

const Sample: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <div className="min-w-0">
    <p className="text-muted-foreground mb-2 text-[12px]">{name}</p>
    {children}
  </div>
);

const BarSample: React.FC<
  Pick<ActionBarProps, "action" | "children" | "dismiss" | "logTitle" | "barHeight"> & {
    initiallyOpen?: boolean;
  }
> = ({ initiallyOpen = false, ...props }) => {
  const [open, setOpen] = useState(initiallyOpen);
  const [height, setHeight] = useState(100);
  return (
    <ActionBar
      {...props}
      log={LOG}
      logOpen={open}
      onLogOpenChange={setOpen}
      logHeight={height}
      onLogHeightChange={setHeight}
      defaultLogHeight={100}
    />
  );
};

const HandleSample: React.FC<{ direction: "horizontal" | "vertical" }> = ({ direction }) => {
  const group = useRef<ImperativePanelGroupHandle>(null);
  return (
    <PanelGroup
      ref={group}
      direction={direction}
      className="border-border border"
      style={{ height: 120 }}
    >
      <Panel defaultSize={50} minSize={20} />
      <ResizeHandle
        label={`Resize, ${direction}`}
        direction={direction}
        onReset={() => group.current?.setLayout([50, 50])}
      />
      <Panel defaultSize={50} minSize={20} />
    </PanelGroup>
  );
};

const PixelHandleSample: React.FC = () => {
  const [width, setWidth] = useState(120);
  return (
    <div className="border-border h-[120px] border">
      <div style={{ width }} className="relative h-full p-2 font-mono text-[12px]">
        {width} px
        <PixelResizeHandle
          label="Resize, px"
          side="right"
          value={width}
          min={80}
          max={200}
          onChange={setWidth}
          onReset={() => setWidth(120)}
        />
      </div>
    </div>
  );
};

/** Every component and state of components/kit. Development only, removed in step 3. */
const KitPage: React.FC = () => {
  const [view, setView] = useState<"detail" | "compare" | "tree">("detail");
  const [pupil, setPupil] = useState<"disk" | "polygon" | "elt">("disk");
  const [wavelength, setWavelength] = useState("800");
  const [centre, setCentre] = useState("");
  const [obscuration, setObscuration] = useState("0.28");
  const [modes, setModes] = useState("10");
  const [preset, setPreset] = useState("basic");
  const [arms, setArms] = useState(4);
  const [phase, setPhase] = useState(true);
  const [focal, setFocal] = useState(false);
  const noop = () => undefined;

  return (
    <div className="px-8 text-[14px] leading-[1.4]">
      <h1 className="font-display mb-8 text-[42px] leading-[44px] font-medium tracking-[-0.02em]">
        Kit
      </h1>

      <Section title="Type" columns={3}>
        <Sample name="font-display 42/44, 500">
          <p className="font-display text-[42px] leading-[44px] font-medium tracking-[-0.02em]">
            80.2 χ² λ α Σ
          </p>
        </Sample>
        <Sample name="font-sans 14, 400 500 600">
          <p>
            χ² = Σ w·(observed − model)², <span className="font-medium">λ 800 nm, α 0.5</span>,{" "}
            <span className="font-semibold">≥ 2.5 µm ± 3 × 10 → ∞ θ π</span>
          </p>
        </Sample>
        <Sample name="font-mono 13/19, 400">
          <p className="font-mono text-[13px] leading-[19px]">
            χ²/nfree 8 911, λ 7.4 µm, α, Σ ‹ › − +<br />
            0123456789012345678901
          </p>
        </Sample>
      </Section>

      <Section title="Buttons" columns={3}>
        <Sample name="primary">
          <Button>New session</Button>
        </Sample>
        <Sample name="primary, disabled">
          <Button disabled>New session</Button>
        </Sample>
        <Sample name="outline">
          <Button variant="outline">Check for updates</Button>
        </Sample>
        <Sample name="outline, disabled">
          <Button variant="outline" disabled>
            Check for updates
          </Button>
        </Sample>
        <Sample name="TextButton: default, muted, danger, disabled">
          <div className="flex h-9 items-center gap-5">
            <TextButton>Open detail</TextButton>
            <TextButton variant="muted">Cancel</TextButton>
            <TextButton variant="danger">Delete for good?</TextButton>
            <TextButton disabled>Open</TextButton>
          </div>
        </Sample>
      </Section>

      <Section title="Action bar" columns={1}>
        <Sample name="idle">
          <BarSample
            action={{ title: "Run analysis", subtitle: "Run 6, from run 5", onClick: noop }}
          >
            {searchCall}
          </BarSample>
        </Sample>
        <Sample name="running, log open">
          <BarSample
            initiallyOpen
            action={{
              title: "Cancel",
              subtitle: "Run 6 is running",
              onClick: noop,
              state: "running",
            }}
            logTitle={
              <span className="flex items-center gap-2">
                <span className="bg-running size-2.5" />
                Log of run 6
              </span>
            }
          >
            {searchCall}
          </BarSample>
        </Sample>
        <Sample name="confirmation">
          <BarSample
            action={{ title: "Run anyway", subtitle: "Run 6, from run 5", onClick: noop }}
            dismiss={{ label: "Cancel", onClick: noop }}
          >
            <p>
              <strong className="font-semibold">Undersampled images</strong>
              <br />
              1.62 px per λ·f/D, below 2
            </p>
          </BarSample>
        </Sample>
        <Sample name="failure">
          <BarSample
            action={{ title: "Run analysis", subtitle: "Run 6, from run 5", onClick: noop }}
          >
            <p>
              <StatusTag tone="error">Run 6 failed</StatusTag>{" "}
              <span className="text-terminal-log">The message of the core is in the log</span>
            </p>
          </BarSample>
        </Sample>
        <Sample name="disabled, barHeight 92">
          <BarSample
            barHeight={92}
            action={{
              title: "Go to Search",
              subtitle: "1 value to correct",
              onClick: noop,
              state: "disabled",
            }}
          >
            <PythonCall>
              <span className="text-terminal-accent">with</span>{" "}
              fits.open(&quot;nominal3.fits&quot;) <span className="text-terminal-accent">as</span>{" "}
              hdul:
              {"\n    img = np.array([h.data for h in hdul])"}
            </PythonCall>
          </BarSample>
        </Sample>
      </Section>

      <Section title="Choices" columns={3}>
        <Sample name="Segmented">
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "detail", label: "Detail" },
              { value: "compare", label: "Compare" },
              { value: "tree", label: "Tree" },
            ]}
          />
        </Sample>
        <Sample name="Segmented, one option disabled">
          <Segmented
            label="Pupil"
            value={pupil}
            onChange={setPupil}
            options={[
              { value: "disk", label: "Disk" },
              { value: "polygon", label: "Polygon" },
              { value: "elt", label: "ELT", disabled: true },
            ]}
          />
        </Sample>
        <Sample name="Segmented, bordered false">
          <Segmented
            label="View without border"
            bordered={false}
            value={view}
            onChange={setView}
            options={[
              { value: "detail", label: "Detail" },
              { value: "compare", label: "Compare" },
              { value: "tree", label: "Tree" },
            ]}
          />
        </Sample>
      </Section>

      <Section title="Settings" columns={3}>
        <Sample name="Field: value, placeholder, slider">
          <Field label="Wavelength λ" value={wavelength} onChange={setWavelength} unit="nm" />
          <Field
            label="Centre x"
            value={centre}
            onChange={setCentre}
            unit="px"
            placeholder="auto"
          />
          <Field
            label="Obscuration"
            value={obscuration}
            onChange={setObscuration}
            unit="/ D"
            slider={{ min: 0, max: 1, step: 0.01 }}
          />
        </Sample>
        <Sample name="Field: error (below 30), disabled">
          <Field
            label="Fitted modes"
            value={modes}
            onChange={setModes}
            error={Number(modes) >= 30 ? undefined : "min 30, as run 5"}
          />
          <Field label="Flattening" value="1" onChange={noop} disabled />
          <Field
            label="Rotation"
            value="0.5"
            onChange={noop}
            unit="rad"
            slider={{ min: 0, max: 6.28, step: 0.01 }}
            disabled
          />
        </Sample>
        <Sample name="SelectField, Stepper, Checkbox">
          <SelectField
            label="Preset"
            value={preset}
            onChange={setPreset}
            options={[
              { value: "basic", label: "Basic" },
              { value: "full", label: "Full" },
            ]}
          />
          <SelectField
            label="Preset, disabled"
            value="basic"
            onChange={noop}
            options={[{ value: "basic", label: "Basic" }]}
            disabled
          />
          <Stepper label="Spider arms" value={arms} onChange={setArms} max={6} />
          <Stepper label="Spider arms, disabled" value={0} onChange={noop} disabled />
          <div className="flex flex-wrap gap-x-6">
            <Checkbox label="Phase aberrations" checked={phase} onChange={setPhase} />
            <Checkbox label="Focal scale" checked={focal} onChange={setFocal} />
            <Checkbox label="Disabled" checked onChange={noop} disabled />
          </div>
        </Sample>
      </Section>

      <Section title="Status tags" columns={4}>
        <Sample name="success">
          <StatusTag tone="success">χ² −91.6 %</StatusTag>
        </Sample>
        <Sample name="error">
          <StatusTag tone="error">undersampled, below 2</StatusTag>
        </Sample>
        <Sample name="neutral">
          <StatusTag tone="neutral">marginal, below 2.5</StatusTag>
        </Sample>
        <Sample name="plain">
          <StatusTag tone="plain">χ² n/a</StatusTag>
        </Sample>
      </Section>

      <Section title="Panels" columns={3}>
        <Sample name="PanelHeader, KeyValue">
          <div className="border-rule border">
            <PanelHeader title="Defocus" bordered>
              <TextButton>Change images</TextButton>
            </PanelHeader>
            <div className="px-4 py-1.5">
              <KeyValue label="χ²/nfree" value="774.975" />
              <KeyValue label="Pixel size" value="7.4" unit="µm" />
              <KeyValue
                size="lg"
                label="Sampling"
                tag={<StatusTag tone="success">well sampled</StatusTag>}
                value="3.24"
                unit="px per λ·f/D"
              />
            </div>
            <PanelHeader title="Spider arms" className="border-border border-t">
              <Stepper label="Spider arms in header" hideLabel value={arms} onChange={setArms} />
            </PanelHeader>
          </div>
        </Sample>
        <Sample name="ResizeHandle, both directions">
          <div className="grid grid-cols-2 gap-6">
            <HandleSample direction="horizontal" />
            <HandleSample direction="vertical" />
          </div>
        </Sample>
        <Sample name="PixelResizeHandle, 80 to 200 px">
          <PixelHandleSample />
        </Sample>
        <Sample name="EmptyPanel">
          <EmptyPanel>No run selected. Run 6 starts from zero phase.</EmptyPanel>
        </Sample>
      </Section>

      <Section title="Data" columns={4}>
        <Sample name="MapFrame, image">
          <MapFrame kind="image" label="−10 mm">
            <div className="size-full bg-[radial-gradient(circle,white,transparent_40%)]" />
          </MapFrame>
        </Sample>
        <Sample name="MapFrame, map">
          <MapFrame kind="map" label="Phase">
            <div className="size-full rounded-full bg-[#92c5de]" />
          </MapFrame>
        </Sample>
        <Sample name="Colorbar">
          <Colorbar
            label="Phase"
            colorscale={DIVERGING_COLORSCALE}
            ticks={["−200", "0", "+200 nm"]}
          />
          <Colorbar
            className="mt-6"
            label="Image"
            colorscale={[
              [0, "#000000"],
              [1, "#ffffff"],
            ]}
            ticks={["0", "max"]}
          />
        </Sample>
      </Section>
    </div>
  );
};

export default KitPage;
