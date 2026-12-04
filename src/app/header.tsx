"use client";
import { APP_NAME } from "@/config";
import { onAuthStateChanged, signOut } from "@/flare";
import { Store } from "@/store";
import { User } from "@/types";
import { useStore } from "@zuzjs/store";
import { AVATAR, Avatar, Box, Button, ColorScheme, css, Flex, Icon, ORIGIN, Spinner, Text, useContextMenu } from "@zuzjs/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const Header = () => {
    const { dispatch: userDispatch, ...me } = useStore<Pick<User, "uid" | "email" | "name" | "loading">>(
        Store.User,
        (s) => ({ uid: s.uid, email: s.email, name: s.name, loading: s.loading }),
        (prev, next) =>
            prev.uid === next.uid &&
            prev.email === next.email &&
            prev.name === next.name &&
            prev.loading === next.loading,
    );
    const router = useRouter();
    const userMenuParent = useRef<HTMLButtonElement>(null);
    const { showMenu } = useContextMenu();

    const handleSignOut = () => {
        userDispatch({ loading: true });
        signOut()
            .then(() => {
                userDispatch({ loading: false, id: null, uid: null, email: undefined, name: undefined });
                router.push(`/?_=${Date.now()}`);
            })
            .catch(() => {
                userDispatch({ loading: false });
            });
    };

    const showUserMenu = () => {
        showMenu(userMenuParent, {
            items: [
                {
                    label: `Signout`,
                    onSelect: () => {
                        handleSignOut();
                    },
                },
            ],
            origin: ORIGIN.TopRight,
        });
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged((user) => {
            if (user) {
                userDispatch({
                    id: user.uid ?? null,
                    uid: user.uid ?? null,
                    email: user.email ?? undefined,
                    name: (user as { name?: string }).name ?? undefined,
                    loading: false,
                });
            } else {
                userDispatch({
                    id: null,
                    uid: null,
                    email: undefined,
                    name: undefined,
                    loading: false,
                });
            }
        });

        return () => {
            if (typeof unsubscribe === "function") unsubscribe();
        };
    }, [userDispatch]);

    return (
        <Box as={[`header flex aic p:40,25 rel zIndex:99 @ph(p:20) h:70`]}>
            <Box as={`logo flex aic flex:1`}>
                <Link href={`/`} className={css(`tdn`)}>
                    <Flex aic as={`app-logo rel -fx`} gap={10}>
                        <Icon name={`ship`} as={`s:lg c:$primary opacity:0.5`} />
                        <Text as={`s:lg bold`} tfx={`fog`}>{APP_NAME}</Text>
                    </Flex>
                </Link>
            </Box>

            <Flex aic jce>
                {me.loading ? (
                    <Spinner />
                ) : me.uid ? (
                    <Box as={`flex aic gap:10`}>
                        <Button
                            ref={userMenuParent}
                            onClick={showUserMenu}
                            as={`bg:transparent! c:$text flex aic gap:6`}
                        >
                            <Avatar alt={me.name ?? `Z`} type={AVATAR.Square} />
                            <Icon name={`arrow-down`} as={`c:$text s:10`} />
                        </Button>
                    </Box>
                ) : (
                    <Link
                        href={{ pathname: "/u/signin" }}
                        className={css(`mr:20 flex aic gap:6 bg:$primary tdn p:6,10 r:$radius-xl c:$text-btn bold`)}
                    >
                        <Icon name={`frame`} />
                        Sign in
                    </Link>
                )}
                <ColorScheme />
            </Flex>
        </Box>
    );
};

export default Header;
