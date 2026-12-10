const form = document.getElementById('chatForm');
const input = document.getElementById('messageInput');
const messages = document.getElementById('messages');
const typing = document.getElementById('typing');

let conversationId =
  localStorage.getItem('anas_v4_conversation_id') || null;

let conversationToken =
  localStorage.getItem('anas_v4_conversation_token') || null;

let busy = false;

function addMessage(role, text) {
  const article = document.createElement('article');
  article.className = `message ${role}`;

  const card = document.createElement('div');
  card.className = 'message-card';
  card.textContent = String(text || '').trim();

  article.appendChild(card);
  messages.appendChild(article);
  messages.scrollTop = messages.scrollHeight;

  return article;
}

function setTyping(show) {
  typing.hidden = !show;

  if (show) {
    messages.scrollTop = messages.scrollHeight;
  }
}

function extractAnswer(data) {
  if (!data || typeof data !== 'object') return '';

  if (typeof data.answer === 'string') return data.answer;
  if (typeof data.message === 'string') return data.message;
  if (typeof data.reply === 'string') return data.reply;

  if (Array.isArray(data.messages) && data.messages.length) {
    const lastAssistant = [...data.messages]
      .reverse()
      .find(item =>
        item &&
        ['assistant', 'anas', 'bot'].includes(item.role) &&
        typeof item.content === 'string'
      );

    if (lastAssistant) return lastAssistant.content;
  }

  return '';
}

async function sendMessage(text) {
  const payload = {
    message: text,
    conversationId,
    conversationToken,
    pageUrl: window.location.href,
    locale: document.documentElement.lang || 'ar'
  };

  const guestName = localStorage.getItem('anas_guest_name');
  const guestPhone = localStorage.getItem('anas_guest_phone');
  const guestEmail = localStorage.getItem('anas_guest_email');

  if (guestName) payload.name = guestName;
  if (guestPhone) payload.phone = guestPhone;
  if (guestEmail) payload.email = guestEmail;

  const response = await fetch('/api/anas/message', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Orbit-Locale': payload.locale
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message ||
      data.error ||
      'تعذر إرسال الرسالة'
    );
  }

  conversationId =
    data.conversationId ||
    conversationId;

  conversationToken =
    data.conversationToken ||
    conversationToken;

  if (conversationId) {
    localStorage.setItem(
      'anas_v4_conversation_id',
      conversationId
    );
  }

  if (conversationToken) {
    localStorage.setItem(
      'anas_v4_conversation_token',
      conversationToken
    );
  }

  return extractAnswer(data);
}

form.addEventListener('submit', async event => {
  event.preventDefault();

  const text = input.value.trim();

  if (!text || busy) return;

  busy = true;
  input.disabled = true;

  addMessage('user', text);
  input.value = '';
  input.style.height = 'auto';

  setTyping(true);

  try {
    const answer = await sendMessage(text);

    setTyping(false);

    addMessage(
      'anas',
      answer || 'ممكن توضحون أكثر؟'
    );
  } catch (error) {
    setTyping(false);

    addMessage(
      'anas',
      'صار خلل بسيط، حاولوا مرة ثانية'
    );

    console.error('Anas V4 error:', error);
  } finally {
    busy = false;
    input.disabled = false;
    input.focus();
  }
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height =
    `${Math.min(input.scrollHeight, 140)}px`;
});

input.addEventListener('keydown', event => {
  if (
    event.key === 'Enter' &&
    !event.shiftKey
  ) {
    event.preventDefault();
    form.requestSubmit();
  }
});
