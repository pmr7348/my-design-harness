declare interface ActionButtonVariant {
  /**
  * @default "brandSolid"
  */
  variant: "brandSolid" | "neutralSolid" | "neutralWeak" | "ghost";
  size: "small" | "medium" | "large";
}

export declare type ActionButtonVariantProps = Partial<ActionButtonVariant>;
