import React, { useState, useEffect, useRef } from 'react';
import { useMessages } from '../context/MessagesContext';
import { useEnsureUsers } from '../lib/useEnsureUsers';
import Avatar from './Avatar';
import { displayName as nameOf } from '../data/business';
import { EMAIL_NOT_CONFIRMED, emailNeededText } from '../data/emailConfirm';
import { MESSAGE_MAX } from '../data/messageLimits';

const displayName = (userId, users, loc, role) => {
    if (!userId) return role === 'seller' ? (loc === 'en' ? 'Seller' : 'Vendedor') : (loc === 'en' ? 'Buyer' : 'Comprador');
    if (userId.startsWith('guest')) return loc === 'en' ? 'Guest buyer' : 'Comprador invitado';
    return nameOf(users[userId]) || (loc === 'en' ? 'User' : 'Usuario');
};

// In a support chat a colleague's answer belongs on the staff side too.
const onOurSide = (thread, msg, user) =>
    msg.from === user.id || Boolean(thread.asStaff && msg.from !== thread.buyerId);

// One conversation, as its own box that expands/collapses independently of
// every other conversation. Messages are only marked read while it is open.
const ThreadBox = ({ thread, open, onToggle, label, counterpart, unread, user, users, loc, role, L }) => {
    const { sendMessage, markRead } = useMessages();
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const endRef = useRef(null);
    const messageCount = thread.messages.length;

    useEffect(() => {
        if (open) markRead(thread.id, role);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, messageCount, thread.id, role, markRead]);

    useEffect(() => {
        if (open) endRef.current?.scrollIntoView({ block: 'nearest' });
    }, [open, messageCount]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!draft.trim() || sending) return;
        setSending(true);
        try {
            await sendMessage(thread.id, draft);
            setDraft('');
        } catch (err) {
            // Other failures leave the draft in the box to retry.
            if (err.message === EMAIL_NOT_CONFIRMED) alert(emailNeededText(loc));
            else if (err.message === 'TOO_MANY_REQUESTS') alert(L.tooMany);
        } finally {
            setSending(false);
        }
    };

    const last = thread.messages[messageCount - 1];
    const fromTeam = thread.isSupport && !thread.asStaff;

    return (
        <div className={`chat-thread-box ${open ? 'chat-thread-box--open' : ''}`} data-thread-id={thread.id}>
            <button type="button" className="chat-thread-head" aria-expanded={open} onClick={onToggle}>
                <Avatar name={label} src={counterpart?.avatarUrl} size={32} />
                <span className="chat-thread-head-text">
                    <strong>{role === 'buyer' && !thread.isSupport ? `${L.withSeller} ${label}` : label}</strong>
                    <span className="chat-thread-head-sub">{L.about}: {thread.itemTitle}</span>
                    {!open && last && (
                        <span className="chat-thread-head-preview">
                            {last.from === user.id ? `${L.you}: ` : ''}{last.text}
                        </span>
                    )}
                </span>
                {!open && unread > 0 && <span className="chat-toggle-unread">{unread}</span>}
                <span className="chat-toggle-chevron" aria-hidden>{open ? '▲' : '▼'}</span>
            </button>
            {open && (
                <div className="chat-thread-body">
                    <p className="chat-email-notice">
                        <span className="chat-email-notice-icon" aria-hidden>✉</span>
                        {L.emailNotify}
                    </p>
                    <div className="seller-chat-messages chat-thread-messages">
                        {thread.messages.map(msg => {
                            const isMe = msg.from === user.id;
                            return (
                                <div
                                    key={msg.id}
                                    className={`seller-chat-bubble ${onOurSide(thread, msg, user) ? 'seller-chat-bubble--me' : 'seller-chat-bubble--them'}`}
                                >
                                    <p className="seller-chat-meta">
                                        {isMe ? L.you : fromTeam ? L.support : displayName(msg.from, users, loc, role === 'seller' ? 'buyer' : 'seller')}
                                    </p>
                                    <p>{msg.text}</p>
                                </div>
                            );
                        })}
                        <div ref={endRef} />
                    </div>
                    <form onSubmit={handleSend} className="seller-chat-compose">
                        <input
                            type="text"
                            value={draft}
                            maxLength={MESSAGE_MAX}
                            onChange={e => setDraft(e.target.value)}
                            placeholder={L.typeMessage}
                            className="seller-input seller-input--grow"
                        />
                        <button type="submit" className="seller-action-btn" disabled={!draft.trim() || sending}>
                            {L.send}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

const ChatPanel = ({
    loc,
    user,
    users,
    threads,
    role,
    activeThreadId,
    onSelectThread,
    compact = false,
    // collapsible: render every conversation as its own box that expands and
    // collapses independently (all start collapsed). Used by the profile page.
    // initialOpenThreadId: a conversation to start expanded, e.g. when the page
    // was opened from a message link.
    collapsible = false,
    initialOpenThreadId = null,
}) => {
    const { sendMessage, markRead } = useMessages();
    const [messageDraft, setMessageDraft] = useState('');
    const [sending, setSending] = useState(false);
    const chatEndRef = useRef(null);
    const [openIds, setOpenIds] = useState(() => new Set(initialOpenThreadId ? [initialOpenThreadId] : []));

    // Other parts of the page (e.g. "Message seller") can ask for one
    // conversation to be opened: window event 'subasti:open-chat' with
    // { detail: { threadId } }.
    useEffect(() => {
        const openIt = (e) => {
            const id = e.detail?.threadId;
            if (id) setOpenIds(prev => new Set(prev).add(id));
        };
        window.addEventListener('subasti:open-chat', openIt);
        return () => window.removeEventListener('subasti:open-chat', openIt);
    }, []);

    // 'mixed' (the unified Messages tab) shows both buyer and seller threads
    // together, so the buyer/seller perspective is derived per-thread from
    // who's on which side, instead of a single role fixed for the whole list.
    // A support chat's sides are fixed: the team answers, the user asks.
    const roleFor = (thread) => {
        if (thread.isSupport) return thread.asStaff ? 'seller' : 'buyer';
        if (role !== 'mixed') return role;
        return thread.sellerId === user.id ? 'seller' : 'buyer';
    };

    const L = loc === 'en' ? {
        you: 'You',
        typeMessage: 'Type a message…',
        send: 'Send',
        noThreads: role === 'buyer'
            ? 'No conversations yet. Message a seller from any item page.'
            : role === 'seller'
                ? 'No conversations yet. Buyers can message you from your listings.'
                : 'No conversations yet.',
        emailNotify: "You'll get an email whenever someone sends you a new message.",
        tooMany: 'You are sending messages too fast. Wait a few minutes and try again.',
        withSeller: 'with seller',
        about: 'About',
        support: 'Subasti support',
    } : {
        you: 'Tú',
        typeMessage: 'Escribe un mensaje…',
        send: 'Enviar',
        noThreads: role === 'buyer'
            ? 'Aún no hay conversaciones. Escríbele a un vendedor desde la página del artículo.'
            : role === 'seller'
                ? 'Aún no hay conversaciones. Los compradores pueden escribirte desde tus publicaciones.'
                : 'Aún no hay conversaciones.',
        emailNotify: 'Recibirás un correo cada vez que alguien te envíe un mensaje nuevo.',
        tooMany: 'Estás enviando mensajes muy rápido. Espera unos minutos e intenta de nuevo.',
        withSeller: 'con el vendedor',
        about: 'Sobre',
        support: 'Soporte Subasti',
    };

    const activeThread = threads.find(t => t.id === activeThreadId);

    // To the user, the team is one voice: no staff names or photos.
    const isTeam = (thread) => Boolean(thread?.isSupport && !thread.asStaff);

    const threadLabel = (thread) => {
        if (isTeam(thread)) return L.support;
        if (roleFor(thread) === 'seller') return displayName(thread.buyerId, users, loc, 'buyer');
        return displayName(thread.sellerId, users, loc, 'seller');
    };

    const counterpartId = (thread) => {
        if (isTeam(thread)) return null;
        return roleFor(thread) === 'seller' ? thread.buyerId : thread.sellerId;
    };

    // Colleagues who wrote in a support chat are named too.
    useEnsureUsers(threads.flatMap(t => (t.asStaff ? [t.buyerId, ...t.messages.map(m => m.from)] : [counterpartId(t)])));

    const counterpartOf = (thread) => users[counterpartId(thread)];

    const unreadCount = (thread) =>
        roleFor(thread) === 'seller' ? (thread.unreadForSeller || 0) : (thread.unreadForBuyer || 0);

    // Classic single-panel mode only (collapsible mode marks read per box).
    useEffect(() => {
        if (!collapsible && activeThreadId && activeThread) markRead(activeThreadId, roleFor(activeThread));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [collapsible, activeThreadId, activeThread?.messages?.length, role, markRead]);

    useEffect(() => {
        if (!collapsible) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [collapsible, activeThread?.messages?.length, activeThreadId]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!activeThreadId || !messageDraft.trim() || sending) return;
        setSending(true);
        try {
            await sendMessage(activeThreadId, messageDraft);
            setMessageDraft('');
        } catch (err) {
            // Other failures leave the draft in the box to retry.
            if (err.message === EMAIL_NOT_CONFIRMED) alert(emailNeededText(loc));
            else if (err.message === 'TOO_MANY_REQUESTS') alert(L.tooMany);
        } finally {
            setSending(false);
        }
    };

    if (!threads.length) {
        return <p className="text-sm text-gray-500">{L.noThreads}</p>;
    }

    if (collapsible) {
        const toggle = (thread) => {
            const willOpen = !openIds.has(thread.id);
            setOpenIds(prev => {
                const next = new Set(prev);
                if (willOpen) next.add(thread.id); else next.delete(thread.id);
                return next;
            });
            if (willOpen) onSelectThread?.(thread.id);
        };
        return (
            <div className="chat-thread-list">
                {threads.map(thread => (
                    <ThreadBox
                        key={thread.id}
                        thread={thread}
                        open={openIds.has(thread.id)}
                        onToggle={() => toggle(thread)}
                        label={threadLabel(thread)}
                        counterpart={counterpartOf(thread)}
                        unread={unreadCount(thread)}
                        user={user}
                        users={users}
                        loc={loc}
                        role={roleFor(thread)}
                        L={L}
                    />
                ))}
            </div>
        );
    }

    return (
        <div className={`seller-chat-wrap ${compact ? 'seller-chat-wrap--compact' : ''}`}>
        <div className={`seller-chat ${compact ? 'seller-chat--compact' : ''}`}>
            {!compact && threads.length > 1 && (
                <div className="seller-chat-threads">
                    {threads.map(thread => (
                        <button
                            key={thread.id}
                            type="button"
                            className={`seller-chat-thread ${activeThreadId === thread.id ? 'seller-chat-thread--active' : ''}`}
                            onClick={() => onSelectThread(thread.id)}
                        >
                            <span className="seller-chat-thread-title">{threadLabel(thread)}</span>
                            <span className="seller-chat-thread-item">{thread.itemTitle}</span>
                            {unreadCount(thread) > 0 && (
                                <span className="seller-chat-unread">{unreadCount(thread)}</span>
                            )}
                        </button>
                    ))}
                </div>
            )}
            {activeThread && (
                <div className="seller-chat-panel">
                    <div className="seller-chat-header">
                        <strong className="inline-flex items-center gap-2">
                            <Avatar name={threadLabel(activeThread)} src={counterpartOf(activeThread)?.avatarUrl} size={28} />
                            <span>
                                {roleFor(activeThread) === 'buyer' && !activeThread.isSupport
                                    ? `${L.withSeller} ${threadLabel(activeThread)}`
                                    : threadLabel(activeThread)}
                            </span>
                        </strong>
                        <span className="text-sm text-gray-500">{L.about}: {activeThread.itemTitle}</span>
                        <p className="chat-email-notice">
                            <span className="chat-email-notice-icon" aria-hidden>✉</span>
                            {L.emailNotify}
                        </p>
                    </div>
                    <div className="seller-chat-messages">
                        {activeThread.messages.map(msg => {
                            const isMe = msg.from === user.id;
                            return (
                                <div
                                    key={msg.id}
                                    className={`seller-chat-bubble ${onOurSide(activeThread, msg, user) ? 'seller-chat-bubble--me' : 'seller-chat-bubble--them'}`}
                                >
                                    <p className="seller-chat-meta">
                                        {isMe ? L.you : isTeam(activeThread) ? L.support : displayName(msg.from, users, loc, roleFor(activeThread) === 'seller' ? 'buyer' : 'seller')}
                                    </p>
                                    <p>{msg.text}</p>
                                </div>
                            );
                        })}
                        <div ref={chatEndRef} />
                    </div>
                    <form onSubmit={handleSend} className="seller-chat-compose">
                        <input
                            type="text"
                            value={messageDraft}
                            maxLength={MESSAGE_MAX}
                            onChange={e => setMessageDraft(e.target.value)}
                            placeholder={L.typeMessage}
                            className="seller-input seller-input--grow"
                        />
                        <button type="submit" className="seller-action-btn" disabled={!messageDraft.trim() || sending}>
                            {L.send}
                        </button>
                    </form>
                </div>
            )}
        </div>
        </div>
    );
};

export default ChatPanel;
