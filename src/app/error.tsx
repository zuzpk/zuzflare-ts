"use client";
import React, { useEffect } from "react";
import ErrorView from "./error-view";

type NextErrorBoundaryProps = {
    error: Error & { digest?: string };
    reset: () => void;
};

const ErrorBoundary: React.FC<NextErrorBoundaryProps> = ({ error, reset }) => {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <ErrorView
            title="Something went wrong"
            message={error?.message || "We're experiencing an unexpected error."}
            action={{
                label: "Try again",
                on: reset,
            }}
        />
    );
};

export default ErrorBoundary;
