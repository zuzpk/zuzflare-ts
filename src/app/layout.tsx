import "@/app/css/app.scss";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, APP_VERSION, ZUZICONS_ID } from "@/config";
import type { Metadata } from "next";
import ZuzStyleRegistry from "./providers/zuz-style-registry";
import RootWrapper from "./wrapper";
import { connection } from "next/server";
import { Suspense } from "react";

const ICON_FONT_CSS = `https://glyph.zuzcdn.net/fonts/${ZUZICONS_ID}/styles.css`;

const getDevStylesheetVersion = async (): Promise<number> => {
    await connection();
    return Date.now();
};

async function DevFontStylesheet() {
    const version = await getDevStylesheetVersion();
    return <link rel="stylesheet" crossOrigin="anonymous" href={`${ICON_FONT_CSS}?v=${version}`} />;
}

export const metadata: Metadata = {
    title: `${APP_NAME}: ${APP_TAGLINE}`,
    description: APP_DESCRIPTION,
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html suppressHydrationWarning lang="en">
            <head>
                <link rel="preconnect" href="https://glyph.zuzcdn.net" />
                {process.env.NODE_ENV === "production" ? (
                    <link
                        rel="stylesheet"
                        crossOrigin="anonymous"
                        href={`${ICON_FONT_CSS}?v=${APP_VERSION}`}
                    />
                ) : (
                    <Suspense fallback={null}>
                        <DevFontStylesheet />
                    </Suspense>
                )}
            </head>
            <body>
                <ZuzStyleRegistry>
                    <RootWrapper>{children}</RootWrapper>
                </ZuzStyleRegistry>
            </body>
        </html>
    );
}
