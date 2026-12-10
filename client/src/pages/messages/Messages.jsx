import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Bell, BellOff, Ban, Download, FileText, Paperclip, Send, X } from 'lucide-react';
import { lostFound, messages as api } from '../../api/sprint3.js';
import { BusyButton, ConfirmDialog, EmptyState, Pill, Skeleton } from '../pageKit.jsx';
import { AuthImage, Avatar, FormDialog, formatFileSize, formatNoticeTime, openProtectedFile } from '../sprint3Kit.jsx';

const MAX_FILES = 5;
const ACCEPT = 'image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip';

function preview(conversation) {
  const last = conversation.lastMessage;
  if (!last) return conversation.kind === 'lost_found' ? 'Lost and Found chat' : 'No messages yet';
  if (last.deleted) return 'Message deleted';
  const who = last.mine ? 'You: ' : '';
  if (last.text) return who + last.text;
  return `${who}${last.attachmentCount} attachment${last.attachmentCount === 1 ? '' : 's'}`;
}

const timeOf = (value) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Feature 1: private messaging between connections (and Lost and Found claim chats, 4.5-4.8).
export default function Messages({ session, focus, onFocusHandled, onNavigate }) {
  const token = session.token;
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [thread, setThread] = useState(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const fileInput = useRef(null);
  const listEnd = useRef(null);

  const loadList = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const result = await api.conversations(token);
      setConversations(result.conversations);
      setLoadError('');
    } catch (error) {
      if (!quiet) setLoadError(error.message);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [token]);

  const loadThread = useCallback(async (id, { quiet = false } = {}) => {
    if (!id) return;
    if (!quiet) setThreadLoading(true);
    try {
      const result = await api.conversation(token, id);
      setThread(result);
      // The single-conversation response has no last-message preview, so keep the list's own.
      const { lastMessage, ...details } = result.conversation;
      setConversations((items) => items.map((item) => (item.id === id ? { ...item, ...details, lastMessage: item.lastMessage ?? lastMessage, unreadCount: 0 } : item)));
    } catch (error) {
      if (!quiet) { toast.error(error.message); setThread(null); }
    } finally {
      if (!quiet) setThreadLoading(false);
    }
  }, [token]);

  useEffect(() => { loadList(); }, [loadList]);

  // A notification (1.4) or another page asks to open a specific conversation.
  useEffect(() => {
    if (focus?.conversationId) {
      setActiveId(focus.conversationId);
      onFocusHandled?.();
    }
  }, [focus, onFocusHandled]);

  useEffect(() => { if (activeId) loadThread(activeId); else setThread(null); }, [activeId, loadThread]);

  // Light polling so new messages show up without a refresh.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      loadList({ quiet: true });
      if (activeId) loadThread(activeId, { quiet: true });
    }, 8000);
    return () => clearInterval(timer);
  }, [activeId, loadList, loadThread]);

  const messageCount = thread?.messages.length ?? 0;
  useEffect(() => { listEnd.current?.scrollIntoView({ block: 'end' }); }, [messageCount, activeId]);

  function addFiles(list) {
    const next = [...files, ...Array.from(list)];
    if (next.length > MAX_FILES) toast.error(`You can attach up to ${MAX_FILES} files per message.`);
    setFiles(next.slice(0, MAX_FILES));
    if (fileInput.current) fileInput.current.value = '';
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!text.trim() && files.length === 0) return;
    setSending(true);
    try {
      const result = await api.send(token, activeId, text.trim(), files);
      setThread((current) => ({ ...current, messages: [...current.messages, result.message] }));
      setText('');
      setFiles([]);
      loadList({ quiet: true });
    } catch (error) {
      toast.error(error.message);
      if (error.status === 403) loadThread(activeId, { quiet: true });
    } finally {
      setSending(false);
    }
  }

  async function runConfirmed() {
    setConfirmBusy(true);
    try {
      if (confirm.type === 'delete') {
        const result = await api.remove(token, activeId, confirm.message.id);
        setThread((current) => ({ ...current, messages: current.messages.map((item) => (item.id === confirm.message.id ? result.message : item)) }));
        toast.success('Message deleted for both of you.');
      } else if (confirm.type === 'block') {
        const result = await api.setBlocked(token, activeId, !thread.conversation.blocked);
        toast.success(result.message);
        await loadThread(activeId, { quiet: true });
      }
      loadList({ quiet: true });
      setConfirm(null);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function toggleMute() {
    try {
      const result = await api.setMuted(token, activeId, !thread.conversation.muted);
      toast.success(result.message);
      setThread((current) => ({ ...current, conversation: { ...current.conversation, muted: result.muted } }));
      setConversations((items) => items.map((item) => (item.id === activeId ? { ...item, muted: result.muted } : item)));
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function finishChat(returned) {
    setConfirmBusy(true);
    try {
      const result = await lostFound.finishChat(token, activeId, returned);
      toast.success(result.message);
      setFinishOpen(false);
      await loadThread(activeId, { quiet: true });
      loadList({ quiet: true });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setConfirmBusy(false);
    }
  }

  const conversation = thread?.conversation;
  const other = conversation?.otherUser;

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Messages</p>
          <h1>Private messages</h1>
          <p className="kit-hint">Message your connections and share pictures or documents. Lost and Found chats with finders also appear here.</p>
        </div>
        <div className="kit-header-actions">
          <button type="button" className="secondary-button" onClick={() => onNavigate?.('people')}>Find people</button>
        </div>
      </header>

      <div className="s3-split">
        <section className="kit-card" aria-labelledby="conversations-title">
          <div className="kit-card-heading">
            <h2 id="conversations-title">Conversations</h2>
            {!loading && <span className="count-pill">{conversations.length}</span>}
          </div>
          {loading && <Skeleton rows lines={4} label="Loading conversations" />}
          {loadError && (
            <div className="notice error" role="alert">
              Conversations could not be loaded: {loadError}{' '}
              <button type="button" className="kit-link-button" onClick={() => loadList()}>Retry</button>
            </div>
          )}
          {!loading && !loadError && conversations.length === 0 && (
            <EmptyState title="No conversations yet">Connect with someone on the People page, then start a chat from their card.</EmptyState>
          )}
          <ul className="s3-list">
            {conversations.map((item) => (
              <li key={item.id}>
                <button type="button" className={`s3-list-item ${item.id === activeId ? 'is-active' : ''}`} onClick={() => setActiveId(item.id)} aria-current={item.id === activeId || undefined}>
                  <Avatar user={item.otherUser} token={token} size={40} />
                  <span className="s3-list-copy">
                    <strong>{item.otherUser?.fullName ?? 'Unknown user'}</strong>
                    <small>{item.kind === 'lost_found' ? `Lost and Found · ${item.lostFoundItem?.description ?? 'item'}` : preview(item)}</small>
                  </span>
                  {item.muted && <BellOff size={14} aria-label="Muted" />}
                  {item.unreadCount > 0 && <span className="s3-badge" aria-label={`${item.unreadCount} unread`}>{item.unreadCount}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {!activeId && (
          <section className="kit-card">
            <EmptyState title="Choose a conversation">Pick a conversation on the left to read and reply.</EmptyState>
          </section>
        )}

        {activeId && (
          <section className="kit-card s3-chat" aria-label="Conversation">
            {threadLoading && !thread && <div style={{ padding: 18 }}><Skeleton lines={5} label="Loading conversation" /></div>}
            {conversation && (
              <>
                <div className="s3-chat-head">
                  <Avatar user={other} token={token} size={42} />
                  <span className="s3-list-copy">
                    <strong>{other?.fullName}</strong>
                    <small>
                      {conversation.kind === 'lost_found'
                        ? `${conversation.lostFoundItem?.isFinder ? 'You found' : 'Possible owner of'}: ${conversation.lostFoundItem?.description ?? 'item'}`
                        : other?.email}
                    </small>
                  </span>
                  <div className="s3-chat-actions">
                    {conversation.kind === 'lost_found' && conversation.status === 'active' && (
                      <button type="button" className="primary-button" onClick={() => setFinishOpen(true)}>Finish chat</button>
                    )}
                    {conversation.kind === 'lost_found' && conversation.status === 'closed' && <Pill tone="muted">Chat finished</Pill>}
                    <button type="button" className="secondary-button" onClick={toggleMute} aria-pressed={conversation.muted}>
                      {conversation.muted ? <><Bell size={14} /> Unmute</> : <><BellOff size={14} /> Mute</>}
                    </button>
                    {(!conversation.blocked || conversation.blocked.byMe) && conversation.status !== 'closed' && (
                      <button type="button" className={conversation.blocked ? 'secondary-button' : 'danger-button'} onClick={() => setConfirm({ type: 'block' })}>
                        <Ban size={14} /> {conversation.blocked ? 'Unblock' : 'Block'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="s3-messages" aria-live="polite">
                  {thread.messages.length === 0 && <p className="s3-system-notice is-info">No messages yet. Say hello.</p>}
                  {thread.messages.map((message) => (message.deleted ? (
                    <p key={message.id} className="s3-deleted-notice">
                      {message.deletedBy.isMe ? 'You' : message.deletedBy.fullName} deleted this message on {formatNoticeTime(message.deletedAt)}
                    </p>
                  ) : (
                    <div key={message.id} className={`s3-bubble-row ${message.mine ? 'is-mine' : ''}`}>
                      <div className="s3-bubble">
                        {message.text}
                        {message.attachments.length > 0 && (
                          <div className="s3-attachments">
                            {message.attachments.map((file) => {
                              const path = api.attachmentPath(activeId, message.id, file.id);
                              return file.kind === 'image' ? (
                                <button key={file.id} type="button" className="s3-attachment-image" onClick={() => setImagePreview({ path, name: file.originalName })} aria-label={`Open picture ${file.originalName}`}>
                                  <AuthImage path={path} token={token} alt={file.originalName} />
                                </button>
                              ) : (
                                <button key={file.id} type="button" className="s3-attachment-file" onClick={() => openProtectedFile(path, token, file.originalName).catch((error) => toast.error(error.message))}>
                                  <FileText size={16} aria-hidden="true" />
                                  <span>{file.originalName}<br /><small>{formatFileSize(file.size)} · Open</small></span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="s3-bubble-meta">
                        <span>{timeOf(message.sentAt)}</span>
                        {message.mine && <button type="button" onClick={() => setConfirm({ type: 'delete', message })}>Delete</button>}
                      </div>
                    </div>
                  )))}
                  {!conversation.canSend && conversation.reason && (
                    <p className={`s3-system-notice ${conversation.status === 'closed' ? 'is-info' : ''}`} role="status">{conversation.reason}</p>
                  )}
                  <span ref={listEnd} />
                </div>

                {conversation.canSend ? (
                  <form className="s3-composer" onSubmit={handleSend}>
                    {files.length > 0 && (
                      <div className="s3-pending-files">
                        {files.map((file, index) => (
                          <span key={`${file.name}-${index}`} className="s3-chip">
                            {file.name} · {formatFileSize(file.size)}
                            <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, i) => i !== index))}><X size={12} /></button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="s3-composer-row">
                      <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={(event) => addFiles(event.target.files)} />
                      <button type="button" className="s3-icon-button" onClick={() => fileInput.current?.click()} aria-label="Attach pictures or documents"><Paperclip size={18} /></button>
                      <textarea
                        value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} rows={1}
                        placeholder={`Message ${other?.fullName ?? ''}`} aria-label="Message"
                        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); handleSend(event); } }}
                      />
                      <BusyButton type="submit" busy={sending} busyLabel="Sending" disabled={!text.trim() && files.length === 0}><Send size={15} /> Send</BusyButton>
                    </div>
                  </form>
                ) : (
                  <div className="s3-composer"><p className="s3-composer-hint">{conversation.reason}</p></div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {confirm?.type === 'delete' && (
        <ConfirmDialog title="Delete this message?" confirmLabel="Delete for both" busyLabel="Deleting" busy={confirmBusy} onConfirm={runConfirmed} onCancel={() => setConfirm(null)}>
          The text and any attachments are removed for both of you. A short notice stays in their place.
        </ConfirmDialog>
      )}
      {confirm?.type === 'block' && (
        <ConfirmDialog
          title={conversation?.blocked ? `Unblock ${other?.fullName}?` : `Block ${other?.fullName}?`}
          confirmLabel={conversation?.blocked ? 'Unblock' : 'Block'} busyLabel="Saving" busy={confirmBusy}
          tone={conversation?.blocked ? 'primary' : 'danger'} onConfirm={runConfirmed} onCancel={() => setConfirm(null)}
        >
          {conversation?.blocked ? 'You will both be able to send messages again.' : 'Neither of you will be able to send messages. They will see that you blocked them. You can unblock later.'}
        </ConfirmDialog>
      )}
      {finishOpen && (
        <FormDialog title="Finish this chat" onClose={() => setFinishOpen(false)} busy={confirmBusy} wide={false}>
          <p>Was the item returned to its owner?</p>
          <p className="s3-muted">
            {conversation?.lostFoundItem?.isFinder
              ? 'Yes marks the item as Returned and removes the listing. No closes only this chat; the listing stays up.'
              : 'Yes asks the finder to confirm before the listing is removed. No closes only this chat.'}
          </p>
          <div className="kit-actions">
            <button type="button" className="secondary-button" disabled={confirmBusy} onClick={() => finishChat(false)}>No, not returned</button>
            <BusyButton type="button" busy={confirmBusy} busyLabel="Saving" onClick={() => finishChat(true)}>Yes, it was returned</BusyButton>
          </div>
        </FormDialog>
      )}
      {imagePreview && (
        <FormDialog title={imagePreview.name} onClose={() => setImagePreview(null)} className="s3-preview">
          <AuthImage path={imagePreview.path} token={token} alt={imagePreview.name} />
          <div className="kit-actions">
            <button type="button" className="secondary-button" onClick={() => setImagePreview(null)}>Close</button>
            <button type="button" className="primary-button" onClick={() => openProtectedFile(imagePreview.path, token, imagePreview.name, { download: true }).catch((error) => toast.error(error.message))}><Download size={14} /> Download</button>
          </div>
        </FormDialog>
      )}
    </div>
  );
}
