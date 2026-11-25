"use client";
import { APP_NAME, REDIRECT_AFTER_OAUTH } from '@/config';
import { sendEmailVerification, signInWithEmailAndPassword } from '@/flare';
import { Store } from '@/store';
import { dynamic } from '@zuzjs/core';
import { FlareErrors, FlareResponseCodes } from '@zuzjs/flare';
import { useStore } from '@zuzjs/store';
import { Button, css, Form, FormHandler, FORMVALIDATION, Group, Input, Password, SnackPosition, Text, useSnack, useToast } from '@zuzjs/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef } from 'react';

const getSafeNextPath = (): string => {
    if (typeof window === 'undefined') return REDIRECT_AFTER_OAUTH;
    const next = new URLSearchParams(window.location.search).get('_nxt');
    if (next && next.startsWith('/') && !next.startsWith('//')) {
        return next;
    }
    return REDIRECT_AFTER_OAUTH;
};

const Signin: React.FC = () => {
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
                title: `Signin Failed`,
                message: err.message || `Please verify your email address before signing in.`,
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

    useEffect(() => {
        if (!loading && uid) {
            const target = getSafeNextPath();
            const sep = target.includes('?') ? '&' : '?';
            router.push(`${target}${sep}_=${Date.now()}`);
        }
    }, [loading, uid, router]);

    useEffect(() => {
        document.title = `Signin to ${APP_NAME}`;
    }, []);

    return (
        <Group as={`abs abc flex aic jcc cols gap:15`}>
            <Form
                ref={form}
                name={`signin`}
                onSubmit={async (data: dynamic) => {
                    form.current?.setLoading(true);
                    snack.clearAll();
                    signInWithEmailAndPassword(data.em, data.psw)
                        .then((resp) => {
                            if (resp.kind === FlareResponseCodes.authSession && resp.refreshToken) {
                                const target = getSafeNextPath();
                                const sep = target.includes('?') ? '&' : '?';
                                router.push(`${target}${sep}_=${Date.now()}`);
                            } else {
                                form.current?.setLoading(false);
                                toast.error(`Unexpected response from server. Please try again later.`);
                            }
                        })
                        .catch((err) => {
                            form.current?.setLoading(false);
                            const errorCode = err?.code ?? err?.error ?? null;
                            if (errorCode === FlareErrors.authWrongPassword) {
                                snack.ok(
                                    {
                                        title: `Signin Failed`,
                                        message: err.message || `Invalid email or password. Please try again.`,
                                        icon: `frame`,
                                        sticky: true,
                                        position: SnackPosition.BottomCenter,
                                    },
                                    {
                                        label: `Recover Password`,
                                        onClick: () => {
                                            router.push(`/u/recover`);
                                        },
                                    },
                                );
                            } else if (errorCode === FlareErrors.authInvalidEmail) {
                                snack.ok(
                                    {
                                        title: `Signin Failed`,
                                        message: err.message || `That email is not registered with us.`,
                                        icon: `frame`,
                                        sticky: true,
                                        position: SnackPosition.BottomCenter,
                                    },
                                    {
                                        label: `Signup Instead`,
                                        onClick: () => {
                                            router.push(`/u/signup`);
                                        },
                                    },
                                );
                            } else if (errorCode === FlareErrors.authEmailNotVerified) {
                                onEmailNotVerified(err, data.em);
                            } else {
                                toast.error(err?.message || `Sign in failed. Please try again.`);
                            }
                        });
                }}
                errors={{
                    em: `Valid email is required`,
                    psw: `Password is required`,
                }}
                as={`flex cols w:320 gap:12`}
            >
                <Text as={`s:xl b:700 mb:10`}>Signin to {APP_NAME}</Text>

                <Input name={`em`} placeholder={`Email`} required with={FORMVALIDATION.Email} />
                <Password name={`psw`} placeholder={`Password`} required />

                <Button type={`submit`} as={`mt:25 bold`}>Sign in</Button>

                <Text as={`mt:35 s:md`}>
                    <Link className={css(`s:md tdn bold &hover(tdu)`)} href={`/u/recover`}>Forgot Password?</Link>
                </Text>
                <Text as={`s:md`}>
                    New here? <Link className={css(`s:md tdn bold &hover(tdu)`)} href={`/u/signup`}>Create account</Link>
                </Text>
            </Form>
        </Group>
    );
};

export default Signin;
