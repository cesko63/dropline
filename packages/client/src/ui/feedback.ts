import { FEEDBACK_LENGTH, type FeedbackTopic } from '@dropline/shared';
import type { Sfx } from '../audio/sfx';

/**
 * The feedback form: a fun rating, what the message is about, and the
 * player's own words. It only collects and shows; `main.ts` sends it.
 */

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

const TOPICS: [FeedbackTopic, string][] = [
  ['idea', 'An idea or wish'],
  ['problem', 'Something felt wrong'],
  ['bug', 'A bug'],
  ['praise', 'Something I liked'],
  ['other', 'Other'],
];

export interface FeedbackDraft {
  topic: FeedbackTopic;
  fun: number;
  text: string;
}

export class FeedbackForm {
  onClose: () => void = () => {};
  /** Send the draft; resolves true once the server has it. */
  onSend: (draft: FeedbackDraft) => Promise<boolean> = async () => false;

  private topic: FeedbackTopic = 'idea';
  private fun = 0;
  private sending = false;
  private readonly text = h('textarea', 'fb-text');
  private readonly count = h('span', 'fb-count');
  private readonly status = h('p', 'fb-status');
  private readonly send = h('button', 'small', 'Send');
  private readonly funButtons: HTMLButtonElement[] = [];
  private readonly topicButtons = new Map<FeedbackTopic, HTMLButtonElement>();

  constructor(
    private readonly root: HTMLElement,
    private readonly sfx: Sfx,
  ) {
    const head = h('div', 'set-head');
    head.append(
      h('h2', '', 'Feedback'),
      h('p', 'fb-lead', 'Tell us what you think: what you liked, what felt wrong, what you would like to see next. Every message is read.'),
    );

    const funRow = h('div', 'fb-fun');
    for (let i = 1; i <= 5; i++) {
      const b = h('button', 'fb-star', '★');
      b.type = 'button';
      b.setAttribute('aria-label', `${i} of 5`);
      b.addEventListener('click', () => {
        this.fun = this.fun === i ? 0 : i;
        this.sfx.uiSelect();
        this.render();
      });
      this.funButtons.push(b);
      funRow.append(b);
    }

    const topicRow = h('div', 'fb-topics');
    for (const [id, label] of TOPICS) {
      const b = h('button', 'fb-topic', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        this.topic = id;
        this.sfx.uiSelect();
        this.render();
      });
      this.topicButtons.set(id, b);
      topicRow.append(b);
    }

    this.text.maxLength = FEEDBACK_LENGTH;
    this.text.rows = 7;
    this.text.placeholder = 'Write anything: the more detail, the better.';
    this.text.addEventListener('input', () => this.render());

    const words = h('div', 'fb-words');
    words.append(this.text, this.count);

    const foot = h('div', 'set-foot');
    const back = h('button', 'quiet small', 'Back');
    back.type = 'button';
    back.addEventListener('click', () => this.close());
    this.send.type = 'button';
    this.send.addEventListener('click', () => void this.submit());
    foot.append(back, this.send);

    const privacy = h(
      'p',
      'fb-privacy',
      'Sent with your callsign and where you are in the game (map, online or practice, browser). The game also counts match numbers on its own, without your name, to make it better.',
    );

    root.append(head, h('p', 'fb-label', 'How much fun is Dropline right now?'), funRow, h('p', 'fb-label', 'What is it about?'), topicRow, words, this.status, foot, privacy);

    window.addEventListener(
      'keydown',
      (e) => {
        if (this.isOpen && e.code === 'Escape') {
          e.preventDefault();
          this.close();
        }
      },
      true,
    );
    this.render();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.root.hidden = false;
    this.say('');
    this.render();
    this.text.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.sfx.uiClose();
    this.onClose();
  }

  private async submit(): Promise<void> {
    const text = this.text.value.trim();
    if (!text || this.sending) return;
    this.sending = true;
    this.say('Sending …');
    this.render();
    const ok = await this.onSend({ topic: this.topic, fun: this.fun, text });
    this.sending = false;
    if (ok) {
      this.text.value = '';
      this.fun = 0;
      this.sfx.uiSelect();
      this.say('Thank you! Your feedback was sent.');
    } else {
      // The words stay in the box, ready to try again.
      this.sfx.uiError();
      this.say('It could not be sent: the server did not answer. Your text is kept; try again in a moment.', true);
    }
    this.render();
  }

  private say(text: string, bad = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('bad', bad);
  }

  private render(): void {
    this.funButtons.forEach((b, i) => {
      b.classList.toggle('on', i < this.fun);
      b.setAttribute('aria-pressed', String(i < this.fun));
    });
    for (const [id, b] of this.topicButtons) {
      b.classList.toggle('on', id === this.topic);
      b.setAttribute('aria-pressed', String(id === this.topic));
    }
    const left = FEEDBACK_LENGTH - this.text.value.length;
    this.count.textContent = left < 200 ? `${left} characters left` : '';
    this.send.disabled = this.sending || this.text.value.trim() === '';
  }
}
