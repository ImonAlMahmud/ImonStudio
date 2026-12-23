import React from "react";
import { Composition } from "remotion";
import { ProductVideoComposition, CompositionProps } from "./Composition";
import { MyHospitalVideo } from "./MyHospitalComposition";

const defaultProps: CompositionProps = {
  project: {
    id: "preview",
    name: "Product Video",
    width: 1920,
    height: 1080,
    fps: 30,
    total_duration: 5,
  },
  scenes: [
    {
      id: "default-scene",
      name: "Default",
      duration_seconds: 5,
      start_offset: 0,
      transition: "fade",
      transition_duration: 0.5,
      background: { type: "gradient", color1: "#0f172a", color2: "#1e293b", angle: 135 },
      layers: [],
    },
  ],
  subtitles: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MyHospitalShowcase"
        component={MyHospitalVideo}
        durationInFrames={1800}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
      id="ProductVideo"
      component={ProductVideoComposition as any}
      durationInFrames={150}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={defaultProps as any}
      calculateMetadata={({ props }: { props: any }) => {
        const p = props as CompositionProps;
        const fps = Math.max(1, Number(p.project?.fps || 30));
        const dur = Math.max(0.5, Number(p.project?.total_duration || 5));
        return {
          durationInFrames: Math.max(1, Math.round(dur * fps)),
          fps,
          width: Math.max(320, Number(p.project?.width || 1920)),
          height: Math.max(180, Number(p.project?.height || 1080)),
        };
      }}
    />
    </>
  );
};
