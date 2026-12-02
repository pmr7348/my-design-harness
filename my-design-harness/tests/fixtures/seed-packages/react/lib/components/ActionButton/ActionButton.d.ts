import { ActionButtonVariantProps } from '@seed-design/css/recipes/action-button';
import { PrimitiveProps } from '@seed-design/react-primitive';
import * as React from "react";
export interface ActionButtonProps extends ActionButtonVariantProps, PrimitiveProps, React.ButtonHTMLAttributes<HTMLButtonElement> {
    /**
     * Works only when `variant` is `ghost`.
     */
    fontWeight?: "regular" | "medium" | "bold";
}
export declare const ActionButton: React.ForwardRefExoticComponent<ActionButtonProps & React.RefAttributes<HTMLButtonElement>>;
