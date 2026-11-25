"use client";
import React from "react";
import ErrorView from "./error-view";

const NotFound: React.FC = () => {
    return (
        <ErrorView
            code={404}
            message={[
                `We looked everywhere`,
                `under the couch, behind the server, even in the trash folder.`,
                `But nope, this page doesn’t exist.`,
            ]}
        />
    );
};

export default NotFound;
