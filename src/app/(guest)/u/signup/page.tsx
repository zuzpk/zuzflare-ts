"use client";
import { APP_NAME, REDIRECT_AFTER_OAUTH } from '@/config';
import { createUserWithEmailAndPassword, sendEmailVerification } from '@/flare';
import { Store } from '@/store';
import { dynamic } from '@zuzjs/core';
import { FlareErrors, FlareResponseCodes } from '@zuzjs/flare';
import { useStore } from '@zuzjs/store';
import { Box, Button, css, Form, FormHandler, FORMVALIDATION, Group, Input, Password, SnackPosition, Text, useSnack, useToast } from '@zuzjs/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef } from 'react';

const Signup: React.FC = () => {
    const { violations, dispatch: appDispatch } = useStore<{
        violations: string[];
    }>(
        Store.App,
        (s) => ({
            violations: s.violations ?? [],
        }),
        (prev, next) => prev.violations === next.violations,
    );
    const { loading, uid } = useStore<{
        loading: boolean;
        uid: string | null;
    }>(
        Store.User,
        (s) => ({
            loading: s.loading,
            uid: s.uid,
        }),
        (prev, next) => prev.loading === next.loading && prev.uid === next.uid,
    );
    const router = useRouter();
    const toast = useToast();
    const snack = useSnack();
    const form = useRef<FormHandler>(null);

    const onEmailNotVerified = useCallback((err: { message?: string }, email: string) => {
        const _snack = snack.confirm(
            {
                title: `Signup Failed`,
                message: err.message || `Please verify your email address.`,
                icon: `frame`,
                sticky: true,
                width: 300,
            },
            {
                label: `Resend Verification Email`,
                onClick: () => {
                    _snack.update({
                        width: 200,
                        actions: [],
                        title: `Sending Verification Email`,
                        message: `Please wait...`,
                        busy: true,
                    });

                    sendEmailVerification(email)
                        .then(() => {
                            _snack.update({
                                width: 200,
                                actions: [],
                                title: `Verification Email Sent`,
                                message: `Please check your inbox.`,
                                busy: false,
                            });
                        })
                        .catch((resendErr) => {
                            _snack.update({
                                width: 200,
                                actions: [],
                                title: `Failed to Send Verification Email`,
                                message: resendErr?.message || `Please try again later.`,
                                busy: false,
                            });
                        });
                },
            },
            {
                label: `Close`,
                onClick: () => {
                    _snack.hide();
                },
            },
        );
    }, [snack]);

    const onSubmit = async (data: dynamic) => {
        form.current?.setLoading(true);
        snack.clearAll();
        appDispatch({ violations: [] });

        createUserWithEmailAndPassword(data.em, data.psw, {
            additionalParams: {
                name: data.nm,
            },
        })
            .then((resp) => {
                if (resp.kind === FlareResponseCodes.authRegistration) {
                    if (resp.verificationRequired || resp.verification_required) {
                        router.push(`/u/verify/${encodeURIComponent(data.em)}`);
                    } else if (resp.refreshToken) {
                        router.push(`${REDIRECT_AFTER_OAUTH}?_=${Date.now()}`);
                    } else {
                        router.push(`/u/verify/${encodeURIComponent(data.em)}?_=${Date.now()}`);
                    }
                } else if (resp.kind === FlareResponseCodes.authRegistrationVerificationRequired) {
                    router.push(`/u/verify/${encodeURIComponent(data.em)}`);
                } else {
                    form.current?.setLoading(false);
                    toast.error(`Unexpected response from server. Please try again later.`);
                }
            })
            .catch((err) => {
                form.current?.setLoading(false);
                const errCode = err?.code ?? err?.error?.code ?? err?.error ?? null;
                const rawViolations = err?.cause?.violations ?? err?.violations;

                if (errCode === FlareErrors.authWeakPassword) {
                    if (Array.isArray(rawViolations)) {
                        appDispatch({ violations: rawViolations });
                    }
                    snack.ok({
                        title: `Signup Failed`,
                        message: err.message || `Password is too weak. Please choose a stronger password.`,
                        icon: `frame`,
                        sticky: true,
                        position: SnackPosition.BottomCenter,
                    });
                } else if (errCode === FlareErrors.authEmailAlreadyInUse) {
                    snack.ok(
                        {
                            title: `Signup Failed`,
                            message: err.message || `Email is already in use. Please choose a different email.`,
                            icon: `frame`,
                            sticky: true,
                            width: 300,
                            position: SnackPosition.BottomCenter,
                        },
                        {
                            label: `Signin Instead`,
                            onClick: () => {
                                router.push(`/u/signin`);
                            },
                        },
                    );
                } else if (errCode === FlareErrors.authEmailNotVerified) {
                    onEmailNotVerified(err, data.em);
                } else {
                    toast.error(err?.message || `Signup failed. Please try again.`);
                }
            });
    };

    useEffect(() => {
        if (!loading && uid) {
            router.push(`${REDIRECT_AFTER_OAUTH}?_=${Date.now()}`);
        }
    }, [loading, uid, router]);

    useEffect(() => {
        document.title = `Signup to ${APP_NAME}`;
        appDispatch({ violations: [] });
    }, [appDispatch]);

    return (
        <Group as={`abs abc flex aic jcc cols gap:15`}>
            <Form
                ref={form}
                name={`signup`}
                onSubmit={onSubmit}
                errors={{
                    nm: `Name is required`,
                    em: `Valid email is required`,
                    psw: `Password is required`,
                    rpsw: `Passwords do not match`,
                }}
                as={`flex cols w:320 gap:12`}
            >
                <Text as={`s:xl b:700 mb:10`}>Create account</Text>
                <Input name={`nm`} placeholder={`Name`} required />
                <Input name={`em`} placeholder={`Email`} required with={FORMVALIDATION.Email} />
                <Password name={`psw`} placeholder={`Password`} required />
                <Password name={`rpsw`} placeholder={`Repeat Password`} required with={`${FORMVALIDATION.MatchField}@psw`} />

                {violations.length > 0 && (
                    <Box as={`flex cols gap:4 mt:4`}>
                        {violations.map((v, i) => (
                            <Text key={`violation-${i}`} as={`s:sm opacity:0.8`}>• {v}</Text>
                        ))}
                    </Box>
                )}

                <Button type={`submit`} as={`mt:25 bold`}>Create Account</Button>

                <Text as={`s:md mv:35`}>
                    By clicking &ldquo;Create account&rdquo;, you agree to the <b>{APP_NAME} Terms of Service</b> and <b>Privacy Policy</b>.
                </Text>
                <Text as={`s:md`}>
                    Already have an account? <Link className={css(`s:md tdn bold &hover(tdu)`)} href={`/u/signin`}>Sign in here</Link>
                </Text>
            </Form>
        </Group>
    );
};

export default Signup;
