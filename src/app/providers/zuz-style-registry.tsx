"use client";
import { flushServerStyles } from "@zuzjs/ui";
import { useServerInsertedHTML } from "next/navigation";
import React, { ReactNode } from "react";

const ZuzStyleRegistry: React.FC<{ children: ReactNode }> = ({ children }) => {
    useServerInsertedHTML(() => {
        const css = flushServerStyles();
        if (!css) return null;
        return (
            <style
                id="zuz-jit-styles"
                data-zuz-jit="true"
                dangerouslySetInnerHTML={{ __html: css }}
            />
        );
    });

    return <>{children}</>;
};

export default ZuzStyleRegistry;
