"use client";
import Done from '@/app/done';
import { confirmEmailLink, sendEmailVerification, verifyEmailWithCode } from '@/flare';
import { _, dynamic } from "@zuzjs/core";
import { FlareErrors } from '@zuzjs/flare';
import { Box, Button, Cover, Form, Group, PinInput, Text, useSnack, useToast } from '@zuzjs/ui';
import { useParams, useRouter } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';

const safeDecode = (value?: string): string => {
    if (!value) return '';
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

const VerifyContent: React.FC = () => {
    const router = useRouter();
    const params = useParams();
    const segments = Array.isArray(params.verification) ? params.verification : [];
    const token = segments[0] ?? '';
    const em = segments[1] ?? '';
    const decodedToken = safeDecode(token);
    const decodedEmail = safeDecode(em);
    const isCodeFlow = Boolean(token && _(token).isEmail());
    const targetEmail = isCodeFlow ? decodedToken : decodedEmail;

    const [canResend, setCanResend] = useState(false);
    const [resending, setResending] = useState(false);
    const [verifying, setVerifying] = useState(!isCodeFlow && Boolean(token));
    const [result, setResult] = useState<{
        type: `success` | `error`;
        code: string;
        title: string;
        message: string;
    } | null>(() =>
        !token
            ? {
                  code: `missing_token`,
                  type: `error`,
                  title: `Invalid Verification Link`,
                  message: `The verification link is missing or incomplete.`,
              }
            : null,
    );
    const snack = useSnack();
    const toast = useToast();
    const verifyingRef = useRef(false);

    const onSuccess = useCallback((resp: dynamic) => {
        setVerifying(false);
        setResult({
            code: `verified`,
            type: `success`,
            title: `Good Job, ${resp?.name ?? `That was easy :)`}`,
            message: `Your account is verified now. Continue to Login`,
        });
    }, []);

    const handleResend = useCallback(() => {
        if (!targetEmail || resending) return;
        setResending(true);
        sendEmailVerification(targetEmail)
            .then(() => {
                toast.success(`Verification code resent. Please check your inbox.`);
                setCanResend(false);
            })
            .catch((err) => {
                toast.error(err?.message || `Failed to resend verification email.`);
            })
            .finally(() => {
                setResending(false);
            });
    }, [targetEmail, resending, toast]);

    useEffect(() => {
        document.title = `Verify Email`;

        if (!token) return;

        if (isCodeFlow) {
            const timer = setTimeout(() => {
                setCanResend(true);
            }, 10_000);
            return () => clearTimeout(timer);
        }

        if (verifyingRef.current) return;
        verifyingRef.current = true;

        confirmEmailLink(decodedToken, decodedEmail)
            .then(onSuccess)
            .catch((err) => {
                setVerifying(false);
                const errCode = err?.code ?? err?.error ?? `verification_failed`;
                const alreadyVerified = errCode === FlareErrors.authEmailAlreadyVerified;
                setResult({
                    code: errCode,
                    type: alreadyVerified ? `success` : `error`,
                    title: alreadyVerified ? `Already verified` : `Verification failed`,
                    message: alreadyVerified
                        ? `Your account is already verified. Continue to Login`
                        : err?.message ?? `Verification failed`,
                });
            });
    }, [token, isCodeFlow, decodedToken, decodedEmail, onSuccess]);

    const canProceedToLogin =
        result?.code === `verified` || result?.code === FlareErrors.authEmailAlreadyVerified;

    return (
        <Group as={`h:100vh w:50vw bg:$surface abs abc flex aic jcc p:150 cols gap:15`}>
            <Cover when={verifying} message={`Verifying...`} />
            {result ? (
                <Done
                    type={result.type}
                    title={result.title}
                    message={result.message}
                    action={{
                        label: canProceedToLogin ? `Login` : `Back to Sign in`,
                        onClick: () => {
                            router.push(`/u/signin`);
                        },
                    }}
                />
            ) : (
                <Form
                    name={`verify`}
                    onSubmit={async (data: dynamic) => {
                        setVerifying(true);
                        verifyEmailWithCode(targetEmail, data.code)
                            .then(onSuccess)
                            .catch((err) => {
                                setVerifying(false);
                                const errCode = err?.code ?? err?.error ?? null;
                                const alreadyVerified = errCode === FlareErrors.authEmailAlreadyVerified;
                                const invalidToken = errCode === FlareErrors.authInvalidToken;

                                const s = snack.ok(
                                    {
                                        title: alreadyVerified ? `Already verified` : `Verification failed`,
                                        message: alreadyVerified
                                            ? `Your account is already verified. Continue to Login`
                                            : err?.message ?? `Verification failed`,
                                        icon: `frame`,
                                        sticky: true,
                                    },
                                    {
                                        label: invalidToken
                                            ? `Re-send code`
                                            : alreadyVerified
                                              ? `Sign in`
                                              : `Ok`,
                                        onClick: () => {
                                            if (invalidToken) {
                                                s.hide();
                                                handleResend();
                                            } else if (alreadyVerified) {
                                                router.push(`/u/signin`);
                                            } else {
                                                s.hide();
                                            }
                                        },
                                    },
                                );
                            });
                    }}
                    errors={{
                        code: `Verification Code is required`,
                    }}
                    as={`flex cols w:320 gap:12`}
                >
                    <Text as={`s:18 mb:10`}>
                        We have sent you a verification code
                        {targetEmail ? (
                            <>
                                {' '}to <b>{targetEmail}</b>
                            </>
                        ) : null}
                    </Text>

                    <PinInput name={`code`} as={`s:xl! b:900`} length={6} required />

                    <Button type={`submit`} as={`mt:25 bold`}>Verify</Button>

                    {canResend && targetEmail && (
                        <Box as={`mt:25 s:16 flex aic gap:6`}>
                            <Text as={`s:16`}>Code not received?</Text>
                            <Button
                                type={`button`}
                                onClick={handleResend}
                                disabled={resending}
                                as={`bg:transparent! c:$text-primary bold p:0`}
                            >
                                {resending ? `Sending...` : `Re-send code`}
                            </Button>
                        </Box>
                    )}
                </Form>
            )}
        </Group>
    );
};

const Verify: React.FC = () => (
    <Suspense fallback={null}>
        <VerifyContent />
    </Suspense>
);

export default Verify;
