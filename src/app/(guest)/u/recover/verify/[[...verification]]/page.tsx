"use client";
import Done from '@/app/done';
import { recoverAccountWithCode, recoverAccountWithToken } from '@/flare';
import { _, dynamic } from "@zuzjs/core";
import { FlareErrors } from '@zuzjs/flare';
import { Box, Button, Cover, css, Fieldset, Flex, Form, FORMVALIDATION, Group, Password, PinInput, Text, useSnack, Variant } from '@zuzjs/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useState } from 'react';

const safeDecode = (value?: string): string => {
    if (!value) return '';
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

const RecoverVerifyContent: React.FC = () => {
    const router = useRouter();
    const params = useParams();
    const segments = Array.isArray(params.verification) ? params.verification : [];
    const token = segments[0] ?? '';
    const em = segments[1] ?? '';
    const decodedToken = safeDecode(token);
    const decodedEmail = safeDecode(em);
    const isCodeFlow = Boolean(token && _(token).isEmail());
    const displayEmail = isCodeFlow ? decodedToken : decodedEmail;

    const [resend, setResend] = useState(false);
    const [verifying, setVerifying] = useState(false);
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
                  title: `Invalid Recovery Link`,
                  message: `The password recovery link is missing or incomplete.`,
              }
            : null,
    );
    const snack = useSnack();

    const onSuccess = useCallback((resp: dynamic) => {
        setVerifying(false);
        setResult({
            code: `recovered`,
            type: `success`,
            title: `Good Job, ${resp?.name ?? `That was easy :)`}`,
            message: `Your password is updated. Go Sign in`,
        });
    }, []);

    useEffect(() => {
        document.title = `Reset Password`;

        if (isCodeFlow) {
            const timer = setTimeout(() => {
                setResend(true);
            }, 10_000);
            return () => clearTimeout(timer);
        }
    }, [isCodeFlow]);

    return (
        <Group as={`abs abc flex aic jcc cols gap:15`}>
            <Cover when={verifying} message={`Updating password...`} />
            {result ? (
                <Done
                    type={result.type}
                    title={result.title}
                    message={result.message}
                    action={{
                        label: result.code === `recovered` ? `Sign in` : `Request new link`,
                        onClick: () => {
                            router.push(result.code === `recovered` ? `/u/signin` : `/u/recover`);
                        },
                    }}
                />
            ) : (
                <Form
                    name={`verify`}
                    onSubmit={async (data: dynamic) => {
                        setVerifying(true);
                        const request = isCodeFlow
                            ? recoverAccountWithCode(decodedToken, data.code, data.repassw)
                            : recoverAccountWithToken(decodedToken, data.repassw);

                        request
                            .then(onSuccess)
                            .catch((err) => {
                                setVerifying(false);
                                const errCode = err?.code ?? err?.error ?? null;
                                const invalidToken = errCode === FlareErrors.authInvalidToken;

                                const s = snack.ok(
                                    {
                                        title: `Recovery failed`,
                                        message: err?.message ?? `Password reset failed. Please try again.`,
                                        icon: `frame`,
                                        sticky: true,
                                    },
                                    {
                                        label: invalidToken ? `Re-send code` : `Ok`,
                                        onClick: () => {
                                            if (invalidToken) {
                                                router.push(`/u/recover?resend=1`);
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
                        passw: `New Password is required`,
                        repassw: `Passwords do not match`,
                    }}
                    as={`flex cols w:400`}
                >
                    <Text as={`s:lg tac`}>
                        {isCodeFlow ? `We have sent you a verification code` : `Choose a new password`}
                    </Text>
                    {displayEmail ? (
                        <Text as={`s:md mb:30 tac dim-50`}>
                            {isCodeFlow ? `to ` : `for `}
                            <b>{displayEmail}</b>
                        </Text>
                    ) : null}

                    <Fieldset legend={`New Password`} as={`flex cols gap:12 p:25 r:40!`}>
                        <Password variant={Variant.Medium} name={`passw`} placeholder={`New Password`} required />
                        <Password
                            variant={Variant.Medium}
                            name={`repassw`}
                            placeholder={`Repeat Password`}
                            required
                            with={`${FORMVALIDATION.MatchField}@passw`}
                        />
                    </Fieldset>

                    {isCodeFlow && (
                        <Fieldset legend={`Verification Code`} as={`flex cols gap:12 p:25 mt:25 r:40!`}>
                            <PinInput name={`code`} as={`s:xl! b:900`} length={6} required />
                        </Fieldset>
                    )}

                    <Flex as={`p:10,25`}>
                        <Button type={`submit`} as={`mt:25 bold w:full`}>Update Password</Button>
                    </Flex>

                    {isCodeFlow && resend && (
                        <Box as={`mt:25 s:16`}>
                            Code not received?{' '}
                            <Link href={`/u/recover?resend=1`} className={css(`tdn bold &hover(tdu)`)}>
                                Re-send code
                            </Link>
                        </Box>
                    )}
                </Form>
            )}
        </Group>
    );
};

const RecoverVerify: React.FC = () => (
    <Suspense fallback={null}>
        <RecoverVerifyContent />
    </Suspense>
);

export default RecoverVerify;
