import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import * as messagesApi from '../api/messages';

const MessagesContext = createContext();

export const useMessages = () => useContext(MessagesContext);

// Polled like notifications and the item page's live bids — no websocket
// infra here. Fast where a chat is on screen, slow elsewhere so unread
// badges still catch up without hammering the API on every page.
const CHAT_POLL_MS = 5000;
const IDLE_POLL_MS = 30000;
const isChatRoute = (pathname) =>
    pathname.startsWith('/profile') || pathname.startsWith('/admin') || pathname.startsWith('/item/');

export const MessagesProvider = ({ children }) => {
    const { user, users } = useAuth();
    const { pathname } = useLocation();
    const [threads, setThreads] = useState([]);
    const [loading, setLoading] = useState(false);
    const [lastEmailNotice, setLastEmailNotice] = useState(null);

    const reloadThreads = useCallback(async () => {
        if (!user) {
            setThreads([]);
            return;
        }
        setLoading(true);
        const data = await messagesApi.fetchThreadsForUser(user.id);
        setThreads(data);
        setLoading(false);
    }, [user]);

    useEffect(() => {
        reloadThreads();
    }, [reloadThreads]);

    // Silent refresh (no loading flag, so the chat doesn't flicker). The
    // sequence guard drops a poll response that was overtaken by a newer
    // request, e.g. one that landed after the user's own send.
    const pollSeq = useRef(0);
    const refreshThreads = useCallback(async () => {
        if (!user) return;
        const seq = ++pollSeq.current;
        try {
            const data = await messagesApi.fetchThreadsForUser(user.id);
            if (seq === pollSeq.current) setThreads(data);
        } catch {
            // Transient failure — the next poll retries.
        }
    }, [user]);

    const chatRoute = isChatRoute(pathname);
    useEffect(() => {
        if (!user) return undefined;
        const poll = () => { if (!document.hidden) refreshThreads(); };
        const interval = setInterval(poll, chatRoute ? CHAT_POLL_MS : IDLE_POLL_MS);
        document.addEventListener('visibilitychange', poll);
        return () => {
            clearInterval(interval);
            document.removeEventListener('visibilitychange', poll);
        };
    }, [user, chatRoute, refreshThreads]);

    const getOrCreateThread = useCallback(async ({ itemId, itemTitle, sellerId, buyerId }) => {
        const thread = await messagesApi.getOrCreateThread({ itemId, itemTitle, sellerId, buyerId });
        setThreads(prev => {
            const exists = prev.some(t => t.id === thread.id);
            if (exists) return prev.map(t => (t.id === thread.id ? thread : t));
            return [thread, ...prev].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        });
        return thread;
    }, []);

    const getOrCreateAdminThread = useCallback(async (targetUserId) => {
        if (!user) throw new Error('NOT_LOGGED_IN');
        const thread = await messagesApi.getOrCreateAdminThread(user.id, targetUserId);
        setThreads(prev => {
            const exists = prev.some(t => t.id === thread.id);
            if (exists) return prev.map(t => (t.id === thread.id ? thread : t));
            return [thread, ...prev].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        });
        return thread;
    }, [user]);

    const sendMessage = useCallback(async (threadId, text) => {
        if (!user) throw new Error('NOT_LOGGED_IN');
        const { thread, emailEntry } = await messagesApi.sendMessage(threadId, user.id, text, users);
        pollSeq.current += 1;
        setThreads(prev => prev.map(t => (t.id === thread.id ? thread : t)).sort((a, b) => b.lastMessageAt - a.lastMessageAt));
        if (emailEntry) setLastEmailNotice(emailEntry);
        return thread;
    }, [user, users]);

    const markRead = useCallback(async (threadId, role) => {
        const thread = await messagesApi.markThreadRead(threadId, role);
        if (!thread) return;
        setThreads(prev => prev.map(t => (t.id === threadId ? thread : t)));
    }, []);

    const sellerThreads = useMemo(
        // Staff also see the team's support chats, whoever started them.
        () => (user ? threads.filter(t => (t.isSupport ? t.asStaff : t.sellerId === user.id)) : []),
        [threads, user]
    );

    const buyerThreads = useMemo(
        () => (user ? threads.filter(t => t.buyerId === user.id) : []),
        [threads, user]
    );

    const unreadSellerCount = useMemo(
        () => sellerThreads.reduce((n, t) => n + (t.unreadForSeller || 0), 0),
        [sellerThreads]
    );

    const unreadBuyerCount = useMemo(
        () => buyerThreads.reduce((n, t) => n + (t.unreadForBuyer || 0), 0),
        [buyerThreads]
    );

    return (
        <MessagesContext.Provider value={{
            threads,
            sellerThreads,
            buyerThreads,
            loading,
            reloadThreads,
            getOrCreateThread,
            getOrCreateAdminThread,
            sendMessage,
            markRead,
            unreadSellerCount,
            unreadBuyerCount,
            lastEmailNotice,
            clearEmailNotice: () => setLastEmailNotice(null),
        }}>
            {children}
        </MessagesContext.Provider>
    );
};
