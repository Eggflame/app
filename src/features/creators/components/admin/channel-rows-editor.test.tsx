import { renderToString } from "react-dom/server";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { ChannelRowsEditor } from "./channel-rows-editor";

interface FormValues {
  channels: {
    platform: ChannelPlatform;
    handle: string;
    url?: string;
    followerCount?: number;
  }[];
}

function Harness() {
  const form = useForm<FormValues>({
    defaultValues: {
      channels: [
        {
          platform: "youtube",
          handle: "@priyaraman",
          url: "https://youtube.com/@priyaraman",
        },
        {
          platform: "linkedin",
          handle: "priyaraman",
          url: "https://linkedin.com/in/priyaraman",
        },
      ],
    },
  });

  return (
    <TooltipProvider>
      <ChannelRowsEditor control={form.control} name="channels" />
    </TooltipProvider>
  );
}

describe("ChannelRowsEditor", () => {
  it("gives the handle input room on a phone, uses 16px text on mobile, and sizes action tap targets", () => {
    const html = renderToString(<Harness />);

    expect(html).toContain(
      "grid-cols-[minmax(0,8rem)_minmax(0,1fr)_36px] sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_40px]",
    );
    expect(html).toContain("text-base md:text-sm");
    expect(html).toMatch(/aria-label="Open channel"[^>]*size-9/);
    expect(html).toMatch(/size-9 sm:size-8[^>]*aria-label="Remove channel"/);
  });
});
