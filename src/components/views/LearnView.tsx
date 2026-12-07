import React, { useState, useRef } from 'react';
import { useNotes } from '../../hooks/useNotes.ts';
import { useTopics } from '../../hooks/useTopics.ts';
import { Flashcard, QuizQuestion } from '../../lib/types.ts';

const SAMPLE_FALLBACK_CARDS: Array<Pick<Flashcard, 'id' | 'question' | 'answer' | 'interval_days' | 'ease'>> = [
  { id: 'sample-c-1', question: 'State the first law of thermodynamics', answer: 'ΔU = Q − W. Energy is conserved.', interval_days: 0, ease: 2.5 },
  { id: 'sample-c-2', question: 'Search time in a balanced binary tree?', answer: 'O(log n)', interval_days: 1, ease: 2.5 },
  { id: 'sample-c-3', question: 'Four conditions for deadlock?', answer: 'Mutual exclusion, hold and wait, no preemption, circular wait.', interval_days: 3, ease: 2.5 },
  { id: 'sample-c-4', question: 'What does third normal form (3NF) remove?', answer: 'Transitive functional dependencies on the candidate key.', interval_days: 7, ease: 2.5 },
];

const SAMPLE_FALLBACK_QUIZ: Array<Pick<QuizQuestion, 'question' | 'options' | 'correct_index' | 'explanation'>> = [
  {
    question: 'Which join keeps every row from the left table?',
    options: ['Inner Join', 'Left Outer Join', 'Cross Join', 'Right Join'],
    correct_index: 1,
    explanation: 'A LEFT OUTER JOIN returns all rows from the left table and matched rows from the right table.',
  },
  {
    question: 'Worst-case time complexity of standard quicksort?',
    options: ['O(n log n)', 'O(n)', 'O(n²)', 'O(log n)'],
    correct_index: 2,
    explanation: 'Quicksort degrades to O(n²) when the chosen pivot is repeatedly the extreme element.',
  },
  {
    question: 'What does an operating system page fault mean?',
    options: ['The requested page is not in physical RAM', 'The disk is completely full', 'The CPU temperature is too high', 'A syntax error in user code'],
    correct_index: 0,
    explanation: 'A page fault is an interrupt raised when a program accesses a memory page not currently mapped in RAM.',
  },
];

export const LearnView: React.FC = () => {
  const {
    notes,
    cards,
    dueCards,
    quizQuestions,
    createNote,
    generateNoteWithAI,
    isGeneratingNote,
    deleteNote,
    summarizeNote,
    generateCards,
    generateQuiz,
    submitQuizAnswer,
    reviewCard,
  } = useNotes();
  const { topics } = useTopics();

  const [noteText, setNoteText] = useState('');
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiSubject, setAiSubject] = useState('');
  const [aiFocus, setAiFocus] = useState('');
  const [aiDepth, setAiDepth] = useState<'concise' | 'standard' | 'comprehensive'>('standard');
  const [aiSelectedTopicId, setAiSelectedTopicId] = useState<string | null>(null);

  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isCardSlidingOut, setIsCardSlidingOut] = useState(false);
  const [practiceAllMode, setPracticeAllMode] = useState(false);

  const [activeQuizIndex, setActiveQuizIndex] = useState(0);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);
  const [processingNoteId, setProcessingNoteId] = useState<string | null>(null);
  const [learnStatusMsg, setLearnStatusMsg] = useState<string | null>(null);
  const [learnErrorMsg, setLearnErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Spaced Repetition Due Cards Selection (newest cards first when practicing all)
  const orderedCards = [...cards].reverse();
  const orderedDueCards = [...dueCards].reverse();
  const activeDeck = practiceAllMode
    ? (orderedCards.length > 0 ? orderedCards : SAMPLE_FALLBACK_CARDS)
    : (orderedDueCards.length > 0 ? orderedDueCards : orderedCards.length > 0 ? orderedCards : SAMPLE_FALLBACK_CARDS);

  const currentCard = activeDeck[activeCardIndex % activeDeck.length];
  const dueCount = dueCards.length;

  const orderedQuiz = [...quizQuestions].reverse();
  const displayQuiz = orderedQuiz.length > 0 ? orderedQuiz : SAMPLE_FALLBACK_QUIZ;
  const currentQuiz = displayQuiz[activeQuizIndex % displayQuiz.length];

  const handleSaveNote = async () => {
    if (noteText.trim().length < 20) return;
    const title = noteText.trim().split('\n')[0].slice(0, 40) || 'Study Note';
    await createNote({ title, body: noteText.trim() });
    setNoteText('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert('File exceeds the 5 MB limit.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      if (text && text.trim().length >= 20) {
        await createNote({ title: file.name.slice(0, 40), body: text.trim() });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleGenerateAINote = async () => {
    if (!aiTopic.trim()) return;
    try {
      await generateNoteWithAI({
        topic: aiTopic.trim(),
        subject: aiSubject.trim() || undefined,
        focusAreas: aiFocus.trim() || undefined,
        depth: aiDepth,
        topicId: aiSelectedTopicId,
      });
      setShowAiModal(false);
      setAiTopic('');
      setAiSubject('');
      setAiFocus('');
      setAiSelectedTopicId(null);
    } catch (err) {
      alert(`AI note generation failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSummarize = async (noteId: string) => {
    setProcessingNoteId(noteId);
    setLearnErrorMsg(null);
    setLearnStatusMsg(null);
    try {
      await summarizeNote(noteId);
      setLearnStatusMsg('Summary generated.');
    } catch (err) {
      setLearnErrorMsg(err instanceof Error ? err.message : 'Failed to summarize note.');
    } finally {
      setProcessingNoteId(null);
    }
  };

  const handleMakeCards = async (noteId: string) => {
    setProcessingNoteId(noteId);
    setLearnErrorMsg(null);
    setLearnStatusMsg(null);
    try {
      const created = await generateCards(noteId);
      setActiveCardIndex(0);
      setIsFlipped(false);
      setLearnStatusMsg(`Generated ${created.length} flashcard${created.length === 1 ? '' : 's'} below.`);
    } catch (err) {
      setLearnErrorMsg(err instanceof Error ? err.message : 'Failed to generate flashcards.');
    } finally {
      setProcessingNoteId(null);
    }
  };

  const handleMakeQuiz = async (noteId: string) => {
    setProcessingNoteId(noteId);
    setLearnErrorMsg(null);
    setLearnStatusMsg(null);
    try {
      const created = await generateQuiz(noteId);
      setActiveQuizIndex(0);
      setSelectedOptionIndex(null);
      setQuizFeedback(null);
      setLearnStatusMsg(`Generated ${created.length} quiz question${created.length === 1 ? '' : 's'} below.`);
    } catch (err) {
      setLearnErrorMsg(err instanceof Error ? err.message : 'Failed to generate quiz.');
    } finally {
      setProcessingNoteId(null);
    }
  };

  // Spaced Repetition SM-2 Review Handler
  const handleReviewSpacedRepetition = async (intervalDays: number) => {
    if (!currentCard) return;

    setIsCardSlidingOut(true);

    if ('user_id' in currentCard) {
      await reviewCard(currentCard.id, intervalDays);
    }

    setTimeout(() => {
      setIsFlipped(false);
      setIsCardSlidingOut(false);
      setActiveCardIndex((prev) => prev + 1);
    }, 220);
  };

  const handleSelectQuizAnswer = async (idx: number) => {
    if (selectedOptionIndex !== null) return;
    setSelectedOptionIndex(idx);

    const isCorrect = idx === currentQuiz.correct_index;
    if (isCorrect) {
      setQuizFeedback('Correct. Mastery updated (+1).');
    } else {
      setQuizFeedback(
        `Saved to your mistakes. The correct answer is: "${currentQuiz.options[currentQuiz.correct_index]}". ${
          currentQuiz.explanation || ''
        }`
      );
    }

    if ('id' in currentQuiz) {
      await submitQuizAnswer({
        questionId: (currentQuiz as QuizQuestion).id,
        chosenIndex: idx,
        correct: isCorrect,
        topicId: (currentQuiz as QuizQuestion).topic_id,
      });
    }

    setTimeout(() => {
      setSelectedOptionIndex(null);
      setQuizFeedback(null);
      setActiveQuizIndex((prev) => prev + 1);
    }, 2000);
  };

  return (
    <div>
      <h1 className="title">Learn</h1>
      <p className="sub">
        Add your notes. Summaries, flashcards, and quizzes are generated from them with AI.
      </p>

      {/* 1. Notes Section */}
      <h2 className="h2">Your Notes</h2>
      <div className="grp">
        <div className="fld">
          <div className="lab">Paste notes or chapter text</div>
          <textarea
            placeholder="Paste text from your notes, slides, or textbook..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
          />
          <div className="ctr" style={{ justifyContent: 'flex-start' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown"
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />
            <button className="btn" onClick={handleSaveNote}>
              Save notes
            </button>
            <button
              className="btn g"
              onClick={() => fileInputRef.current?.click()}
            >
              Upload text file
            </button>
            <button
              className="btn"
              onClick={() => setShowAiModal(!showAiModal)}
            >
              Generate with AI
            </button>
          </div>

          {showAiModal && (
            <div
              style={{
                marginTop: '16px',
                padding: '16px',
                borderRadius: '10px',
                background: 'var(--s1)',
                border: '1px solid var(--bdr)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--ink)' }}>
                  AI Note Generator
                </div>
                <button
                  className="tx"
                  style={{ fontSize: '12px', minHeight: 'auto', padding: '2px 6px' }}
                  onClick={() => setShowAiModal(false)}
                >
                  ✕ Close
                </button>
              </div>

              <div className="lab" style={{ marginBottom: '6px' }}>Topic Name or Concept</div>
              <input
                type="text"
                placeholder="e.g. Dynamic Programming, Virtual Memory, Fourier Series..."
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                style={{ width: '100%', marginBottom: '10px' }}
              />

              {/* Quick suggestion pills from user's planned topics */}
              {topics.length > 0 && (
                <div style={{ marginBottom: '12px' }}>
                  <div className="lab" style={{ fontSize: '11px', marginBottom: '4px' }}>
                    Quick pick from your Plan:
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {topics.slice(0, 6).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="tx sm"
                        style={{
                          fontSize: '11px',
                          padding: '2px 8px',
                          background: aiTopic === t.name ? 'var(--ac)' : 'var(--s2)',
                          color: aiTopic === t.name ? '#fff' : 'var(--ink)',
                          borderRadius: '4px',
                          minHeight: '24px',
                        }}
                        onClick={() => {
                          setAiTopic(t.name);
                          setAiSubject(t.subject);
                          setAiSelectedTopicId(t.id);
                        }}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                <div>
                  <div className="lab" style={{ marginBottom: '4px' }}>Subject (Optional)</div>
                  <input
                    type="text"
                    placeholder="e.g. Algorithms, OS"
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <div className="lab" style={{ marginBottom: '4px' }}>Depth</div>
                  <select
                    value={aiDepth}
                    onChange={(e) => setAiDepth(e.target.value as 'concise' | 'standard' | 'comprehensive')}
                    style={{ width: '100%', height: '38px', borderRadius: '6px', border: '1px solid var(--bdr)', background: 'var(--bg)', color: 'var(--ink)', padding: '0 8px' }}
                  >
                    <option value="concise">Concise (High-Yield 350 words)</option>
                    <option value="standard">Standard (Balanced 600 words)</option>
                    <option value="comprehensive">Comprehensive (Deep Dive 1000 words)</option>
                  </select>
                </div>
              </div>

              <div className="lab" style={{ marginBottom: '4px' }}>Specific Focus or Questions (Optional)</div>
              <input
                type="text"
                placeholder="e.g. Tabulation vs Memoization, Common interview pitfalls..."
                value={aiFocus}
                onChange={(e) => setAiFocus(e.target.value)}
                style={{ width: '100%', marginBottom: '14px' }}
              />

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  className="btn"
                  style={{
                    background: 'linear-gradient(135deg, var(--ac), #8b5cf6)',
                    color: '#fff',
                    border: 'none',
                    flex: 1,
                  }}
                  onClick={handleGenerateAINote}
                  disabled={!aiTopic.trim() || isGeneratingNote}
                >
                  {isGeneratingNote ? 'Generating notes with Gemini...' : 'Generate Notes with Gemini'}
                </button>
              </div>
            </div>
          )}
          <p className="mute sm" style={{ marginTop: '10px' }}>
            Text and Markdown files up to 5 MB supported. Maximum 50,000 characters per note.
          </p>
          {learnErrorMsg && (
            <div style={{ marginTop: '10px', color: '#dc2626', fontSize: '13px' }}>
              {learnErrorMsg}
            </div>
          )}
          {learnStatusMsg && (
            <div style={{ marginTop: '10px', color: 'var(--ac)', fontSize: '13px' }}>
              {learnStatusMsg}
            </div>
          )}
        </div>

        {notes.map((n) => (
          <div key={n.id}>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '140px' }}>
                <div className="nm">{n.title}</div>
                <div className="mute sm">{n.body.split(/\s+/).filter(Boolean).length} words</div>
              </div>
              <button
                className="tx"
                onClick={() => handleSummarize(n.id)}
                disabled={processingNoteId === n.id}
              >
                {processingNoteId === n.id ? 'Working...' : 'Summarize'}
              </button>
              <button
                className="tx"
                onClick={() => handleMakeCards(n.id)}
                disabled={processingNoteId === n.id}
              >
                Make cards
              </button>
              <button
                className="tx"
                onClick={() => handleMakeQuiz(n.id)}
                disabled={processingNoteId === n.id}
              >
                Make quiz
              </button>
              <button
                className="tx"
                style={{ color: 'var(--mute)' }}
                onClick={() => deleteNote(n.id)}
              >
                Delete
              </button>
            </div>

            {n.summary && (
              <div style={{ padding: '0 16px 14px 20px' }}>
                <ul className="sumb">
                  {n.summary.bullets.map((bullet, i) => (
                    <li key={i}>{bullet}</li>
                  ))}
                </ul>
                {n.summary.key_terms && n.summary.key_terms.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px', marginLeft: '34px' }}>
                    {n.summary.key_terms.map((term, i) => (
                      <span
                        key={i}
                        className="sm"
                        style={{
                          background: 'var(--s2)',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          color: 'var(--ac)',
                        }}
                      >
                        {term}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 2. Spaced Repetition Flashcards Section */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '36px' }}>
        <h2 className="h2" style={{ margin: 0 }}>Flashcards</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="sm mute">
            {practiceAllMode
              ? 'Mode: All Cards'
              : dueCount > 0
              ? `${dueCount} Due Today`
              : 'All caught up'}
          </span>
          <button
            className="tx"
            style={{ fontSize: '12px', minHeight: '30px', padding: '0 8px' }}
            onClick={() => setPracticeAllMode(!practiceAllMode)}
          >
            {practiceAllMode ? 'Show Due Only' : 'Practice All'}
          </button>
        </div>
      </div>

      {currentCard ? (
        <div style={{ marginTop: '16px' }}>
          <div
            className={`flip ${isFlipped ? 'f' : ''} ${isCardSlidingOut ? 'out' : ''}`}
            onClick={() => setIsFlipped(!isFlipped)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setIsFlipped(!isFlipped);
              }
            }}
          >
            <div className="fi">
              <div>{currentCard.question}</div>
              <div className="bk">{currentCard.answer}</div>
            </div>
          </div>

          <div className="ctr" style={{ marginTop: 0 }}>
            <button
              className="tx sm"
              onClick={() => {
                setIsFlipped(false);
                setActiveCardIndex((prev) => (prev - 1 + activeDeck.length) % activeDeck.length);
              }}
            >
              Prev
            </button>
            <span className="mute" style={{ alignSelf: 'center' }}>
              See again in
            </span>
            {[1, 3, 7, 21].map((days) => (
              <button
                key={days}
                className="btn g"
                style={{ padding: '0 18px' }}
                onClick={() => handleReviewSpacedRepetition(days)}
              >
                {days}d
              </button>
            ))}
            <button
              className="tx sm"
              onClick={() => {
                setIsFlipped(false);
                setActiveCardIndex((prev) => (prev + 1) % activeDeck.length);
              }}
            >
              Next
            </button>
          </div>
        </div>
      ) : (
        <div className="grp" style={{ marginTop: '16px' }}>
          <div className="row mute">Save some notes, then tap Make cards.</div>
        </div>
      )}

      {/* 3. Quick Quiz Section */}
      {currentQuiz && (
        <>
          <h2 className="h2" style={{ marginTop: '36px' }}>
            Quick Quiz ({(activeQuizIndex % displayQuiz.length) + 1} of {displayQuiz.length})
          </h2>
          <div className="grp pad">
            <p className="nm" style={{ fontSize: '19px' }}>
              {currentQuiz.question}
            </p>
            {currentQuiz.options.map((option, optIdx) => {
              const isChosen = selectedOptionIndex === optIdx;
              const isCorrectAnswer = optIdx === currentQuiz.correct_index;
              let btnClass = 'qo';

              if (selectedOptionIndex !== null) {
                if (isCorrectAnswer) btnClass += ' ok';
                else if (isChosen) btnClass += ' no';
              }

              return (
                <button
                  key={optIdx}
                  className={btnClass}
                  onClick={() => handleSelectQuizAnswer(optIdx)}
                  disabled={selectedOptionIndex !== null}
                >
                  {option}
                </button>
              );
            })}

            {quizFeedback && (
              <p
                className="mute sm"
                style={{
                  marginTop: '14px',
                  minHeight: '21px',
                  color: selectedOptionIndex === currentQuiz.correct_index ? 'var(--ink)' : 'var(--ac)',
                }}
              >
                {quizFeedback}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
};
