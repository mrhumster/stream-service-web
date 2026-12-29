import type * as React from "react";

/**
 * Moveset UI controls are custom elements registered by plain scripts from
 * /public/moveset-ui. Attributes mirror each control's README.
 */
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "moveset-publish": React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > & {
        heading?: string;
        line?: string;
        live?: boolean;
        label?: string;
        "hold-ms"?: number | string;
        streams?: number | string;
        reach?: number | string;
        shake?: number | string;
        disabled?: boolean;
        theme?: "light" | "dark";
        quiet?: boolean;
      };
    }
  }
}
