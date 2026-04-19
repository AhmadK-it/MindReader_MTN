import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Zap, 
  Smartphone, 
  Wifi, 
  BrainCircuit, 
  Trophy, 
  Share2, 
  Volume2, 
  VolumeX,
  ChevronRight,
  RefreshCcw,
  CheckCircle2,
  AlertCircle,
  X,
  Download
} from 'lucide-react';
import { GoogleGenAI, Modality } from "@google/genai";
import { generateGameData } from './lib/gemini';
import { GameData, GamePhase, UserInputs, Question } from './types';

// MTN Branding Colors
const MTN_YELLOW = '#FFCC00';
const MTN_BLACK = '#000000';

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

const App: React.FC = () => {
  const [phase, setPhase] = useState<GamePhase>(GamePhase.START);
  const [inputs, setInputs] = useState<UserInputs>({
    app: '',
    usageHabit: '',
    timePref: ''
  });
  const [gameData, setGameData] = useState<GameData | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [isMuted, setIsMuted] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [speechStatus, setSpeechStatus] = useState<string>('');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [selectedAnswer, setSelectedAnswer] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [answerStatus, setAnswerStatus] = useState<'correct' | 'incorrect' | null>(null);
  
  const aiRef = useRef<GoogleGenAI | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const currentAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Play SFX utility
  const playSFX = useCallback((type: 'click' | 'success' | 'transition' | 'error') => {
    if (isMuted) return;
    const sounds = {
      click: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
      success: 'https://assets.mixkit.co/active_storage/sfx/1435/1435-preview.mp3',
      transition: 'https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3',
      error: 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3'
    };
    const audio = new Audio(sounds[type]);
    audio.volume = 0.4;
    audio.play().catch(() => {}); // Ignore autoplay blocks
  }, [isMuted]);

  const voiceInputHandlerRef = useRef<(text: string) => void>(() => {});

  const speak = useCallback(async (text: string) => {
    if (isMuted || !aiRef.current) return;
    
    // Stop any current speaking
    if (currentAudioSourceRef.current) {
      currentAudioSourceRef.current.stop();
      currentAudioSourceRef.current = null;
    }

    setSpeechStatus('speaking');

    try {
      const response = await aiRef.current.models.generateContent({
        model: "gemini-3.1-flash-tts-preview",
        contents: [{ parts: [{ text: `تحدث بصوت دافئ وطبيعي وبنبرة ودودة جداً باللغة العربية: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        if (!audioContextRef.current) {
          audioContextRef.current = new AudioContext({ sampleRate: 24000 });
        }
        
        const audioData = Uint8Array.from(atob(base64Audio), c => c.charCodeAt(0));
        const audioBuffer = await audioContextRef.current.decodeAudioData(audioData.buffer);
        
        const source = audioContextRef.current.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContextRef.current.destination);
        
        currentAudioSourceRef.current = source;
        source.onended = () => {
          setSpeechStatus('idle');
          currentAudioSourceRef.current = null;
        };
        
        source.start();
      } else {
        setSpeechStatus('idle');
      }
    } catch (e) {
      console.error('Gemini TTS error:', e);
      setSpeechStatus('idle');
    }
  }, [isMuted]);

  const speakQuestion = useCallback((q: Question) => {
    speak(`السؤال هو: ${q.q}. هل الإجابة هي: ألف: ${q.options.A}. أم با: ${q.options.B}. أم جيم: ${q.options.C}. أم دال: ${q.options.D}`);
  }, [speak]);

  const handleAnswer = useCallback((choice: 'A' | 'B' | 'C' | 'D') => {
    if (!gameData || selectedAnswer) return;
    
    setSelectedAnswer(choice);
    const currentQ = gameData.questions[currentQuestionIndex];
    const isCorrect = choice === currentQ.answer;
    setAnswerStatus(isCorrect ? 'correct' : 'incorrect');

    if (isCorrect) {
      setScore(prev => prev + currentQ.points);
      playSFX('success');
      const cheers = ['رائع!', 'يا للروعة!', 'أحسنت!'];
      speak(cheers[Math.floor(Math.random() * cheers.length)]);
    } else {
      playSFX('error');
      speak(`خاطئ! الإجابة هي ${currentQ.answer === 'A' ? 'ألف' : currentQ.answer === 'B' ? 'با' : currentQ.answer === 'C' ? 'جيم' : 'دال'}`);
    }

    setTimeout(() => {
      setSelectedAnswer(null);
      setAnswerStatus(null);
      if (currentQuestionIndex < gameData.questions.length - 1) {
        const nextIdx = currentQuestionIndex + 1;
        setCurrentQuestionIndex(nextIdx);
        speakQuestion(gameData.questions[nextIdx]);
      } else {
        setPhase(GamePhase.RESULTS);
        const finalScore = score + (isCorrect ? currentQ.points : 0);
        speak(`انتهى الاختبار! نتيجتك هي ${finalScore} نقطة.`);
      }
    }, 1500);
  }, [gameData, selectedAnswer, currentQuestionIndex, score, speak, speakQuestion, playSFX]);

  const startGame = () => {
    playSFX('transition');
    setPhase(GamePhase.INPUTS);
    speak('أهلاً بك في قارئ أفكار إم تي إن المذهل! أنا متشوق جداً لمقابلتك. أخبرني أولاً، ما هو أكثر تطبيق تحب استخدامه؟');
  };

  useEffect(() => {
    aiRef.current = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
  }, []);

  // Restore missing functions
  const handleSubmitInputs = async () => {
    if (!inputs.app || !inputs.usageHabit || !inputs.timePref) return;
    
    playSFX('transition');
    setPhase(GamePhase.GENERATING);
    speak('ممتاز! جاري الآن الدخول إلى أعماق أفكارك وتحليل شخصيتك الرقمية... استعد، النتيجة ستكون مذهلة!');
    
    try {
      const data = await generateGameData(inputs);
      setGameData(data);
      setPhase(GamePhase.REVEAL);
      setTimeout(() => {
        speak(`أنت ${data.persona.title}. ${data.persona.bio}. قوتك الخاصة هي ${data.persona.power_move}. هل أنت مستعد للاختبار؟`);
      }, 1000);
    } catch (error) {
      console.error(error);
      setPhase(GamePhase.INPUTS);
    }
  };

  const startQuiz = () => {
    playSFX('transition');
    setPhase(GamePhase.QUIZ);
    setCurrentQuestionIndex(0);
    setScore(0);
    setTimeLeft(60);
    if (gameData) {
      speakQuestion(gameData.questions[0]);
    }
  };

  const handleShare = async () => {
    if (!gameData) return;
    const shareText = `أنا "${gameData.persona.title}" في اختبار MTN Mind Reader! 🌟\n"${gameData.persona.bio}"\n\nاكتشف توأمك الرقمي الآن!`;
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'MTN Mind Reader',
          text: shareText,
          url: window.location.href,
        });
      } catch (err) {
        setShowShareModal(true);
      }
    } else {
      setShowShareModal(true);
    }
  };

  useEffect(() => {
    aiRef.current = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
  }, []);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (phase === GamePhase.QUIZ && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(interval!);
            setPhase(GamePhase.RESULTS);
            speak(`انتهى الوقت! نتيجتك النهائية هي ${score} نقطة.`);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [phase, timeLeft, score, speak]);

  const getReward = (finalScore: number) => {
    const threshold = 200;
    const won = finalScore >= threshold;
    if (finalScore >= 400) return { title: 'الباقة الكبرى', desc: 'لقد فزت بباقة بيانات ضخمة!', status: 'WINNER' };
    if (finalScore >= threshold) return { title: 'قسيمة خصم', desc: 'لقد فزت بقسيمة خصم مميزة!', status: 'WINNER' };
    return { title: 'هدية رمزية', desc: 'حاول مرة أخرى للفوز بالجائزة الكبرى!', status: 'PARTICIPANT' };
  };

  return (
    <div className="min-h-screen bg-mtn-yellow text-mtn-black font-sans selection:bg-mtn-blue selection:text-mtn-white flex flex-col" dir="rtl">
      
      <header className="relative z-20 bg-mtn-white px-6 md:px-10 py-3 md:py-5 flex justify-between items-center border-b-6 border-mtn-blue shadow-sm shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 md:w-12 md:h-12 bg-mtn-yellow rounded-full flex items-center justify-center border-2 border-mtn-blue shadow-sm">
            <Smartphone className="text-mtn-blue w-5 h-5 md:w-6 md:h-6" />
          </div>
          <span className="font-black tracking-tight text-xl md:text-3xl text-mtn-blue uppercase leading-none">MTN <span className="text-mtn-black">Mind Reader</span></span>
        </div>
        <div className="flex items-center gap-3 md:gap-6">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 border-2 border-mtn-blue rounded-xl bg-mtn-grey">
            <Volume2 className="w-4 h-4 text-mtn-blue" />
            <input 
              type="range" 
              min="0.5" 
              max="2" 
              step="0.1" 
              value={speechRate}
              onChange={(e) => {
                const rate = parseFloat(e.target.value);
                setSpeechRate(rate);
                playSFX('click');
              }}
              className="w-16 md:w-24 accent-mtn-blue cursor-pointer"
            />
            <span className="text-[10px] font-black text-mtn-blue w-6 text-center">{speechRate}x</span>
          </div>
          <button 
            onClick={() => {
              if (currentAudioSourceRef.current) {
                currentAudioSourceRef.current.stop();
                currentAudioSourceRef.current = null;
              }
              setIsMuted(prev => !prev);
              playSFX('click');
            }}
            className="p-2 md:p-3 border-2 border-mtn-blue rounded-xl hover:bg-mtn-grey transition-colors text-mtn-blue transition-all active:scale-95 flex items-center gap-2 shrink-0"
          >
            {isMuted ? <VolumeX className="w-5 h-5 md:w-6 md:h-6" /> : <Volume2 className="w-5 h-5 md:w-6 md:h-6" />}
          </button>
          <div className="hidden md:block h-8 w-[2px] bg-mtn-blue/20" />
          <div className="flex items-center gap-2 md:gap-3 px-3 md:px-4 py-2 border-2 border-mtn-blue rounded-xl font-bold bg-mtn-grey text-mtn-blue shadow-sm shrink-0">
            <div className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
            <span className="text-xs md:text-base">LIVE</span>
          </div>
        </div>
      </header>

      <main className="relative z-10 container mx-auto px-6 md:px-10 flex-grow flex flex-col justify-center max-w-6xl py-10">
        <AnimatePresence mode="wait">
          {phase === 'START' && (
            <motion.div 
              key="start"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.1 }}
              className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center"
            >
              <div className="space-y-8 text-right order-2 md:order-1">
                <div className="space-y-4">
                  <h1 className="text-7xl font-black leading-[0.9] text-mtn-blue drop-shadow-sm">
                    اكتشف <br /> <span className="text-mtn-black">توأمك الرقمي</span>
                  </h1>
                  <p className="text-2xl text-mtn-black/70 font-medium leading-relaxed max-w-md">
                    تحدي MTN لقراءة العقول. أجب على 3 أسئلة وسنكشف لك هويتك الرقمية ونختبر ذكاءك بجوائز رائعة.
                  </p>
                </div>
                <div className="flex flex-col items-start gap-4">
                  <button 
                    onClick={() => { playSFX('click'); startGame(); }}
                    className="relative px-12 py-6 bg-mtn-blue text-mtn-white font-black text-2xl rounded-2xl shadow-mtn-sm hover:-translate-y-1 hover:-translate-x-1 active:translate-y-0 active:translate-x-0 transition-all border-2 border-mtn-blue"
                  >
                    <span className="relative flex items-center justify-center gap-3">
                      ابدأ المغامرة الآن
                      <Zap className="w-6 h-6 text-mtn-yellow fill-mtn-yellow" />
                    </span>
                  </button>
                  <p className="text-mtn-blue/60 font-bold flex items-center gap-2 pr-4">
                    <AlertCircle className="w-4 h-4" />
                    اضغط للبدء واكتشاف توأمك الرقمي
                  </p>
                </div>
              </div>
              <div className="order-1 md:order-2 flex justify-center">
                <div className="relative">
                  <motion.div 
                    animate={{ rotate: 360 }}
                    transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                    className="absolute -inset-10 border-4 border-dashed border-mtn-blue/20 rounded-full"
                  />
                  <div className="bg-mtn-white p-10 rounded-[60px] border-4 border-mtn-blue shadow-mtn relative z-10">
                    <BrainCircuit className="w-48 h-48 text-mtn-blue" />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {phase === 'INPUTS' && (
            <motion.div 
              key="inputs"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
              className="space-y-10"
            >
              <div className="text-center space-y-2">
                <h2 className="text-4xl font-black text-mtn-blue uppercase">تحليل الهوية الرقمية</h2>
                <div className="h-2 w-32 bg-mtn-blue mx-auto rounded-full" />
              </div>

              <div className="bg-mtn-white border-4 border-mtn-blue rounded-[32px] p-10 shadow-mtn space-y-10">
                <div className="space-y-4">
                  <label className="text-sm font-black uppercase tracking-widest text-mtn-blue flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-mtn-blue text-mtn-white flex items-center justify-center text-xs">01</span>
                    ما هو تطبيقك المفضل؟
                  </label>
                  <input 
                    type="text"
                    value={inputs.app}
                    onChange={(e) => setInputs(prev => ({ ...prev, app: e.target.value }))}
                    placeholder="مثال: تيك توك، واتساب..."
                    className="w-full bg-mtn-grey border-3 border-mtn-blue/20 rounded-2xl px-8 py-5 text-2xl focus:outline-none focus:border-mtn-blue transition-all font-bold placeholder:text-mtn-blue/30"
                  />
                </div>

                <div className="space-y-4">
                  <label className="text-sm font-black uppercase tracking-widest text-mtn-blue flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-mtn-blue text-mtn-white flex items-center justify-center text-xs">02</span>
                    كيف تصف استهلاكك للبيانات؟
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { id: 'light user', label: 'مستخدم خفيف', icon: '🌱' },
                      { id: 'moderate streamer', label: 'مشاهد متوسط', icon: '📺' },
                      { id: 'heavy downloader', label: 'محمل ثقيل', icon: '⚡' },
                      { id: 'always-on addict', label: 'مدمن إنترنت', icon: '🔥' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => { playSFX('click'); setInputs(prev => ({ ...prev, usageHabit: opt.id })); }}
                        className={`p-5 rounded-2xl border-3 text-right transition-all flex items-center justify-between group h-20 ${
                          inputs.usageHabit === opt.id 
                            ? 'bg-mtn-blue border-mtn-blue text-mtn-white shadow-mtn-sm -translate-y-1' 
                            : 'bg-mtn-grey border-mtn-blue/10 text-mtn-black hover:border-mtn-blue/40'
                        }`}
                      >
                        <span className="text-xl font-black">{opt.label}</span>
                        <span className="text-3xl group-hover:scale-110 transition-transform">{opt.icon}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-sm font-black uppercase tracking-widest text-mtn-blue flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-mtn-blue text-mtn-white flex items-center justify-center text-xs">03</span>
                    متى تفضل استخدام الإنترنت؟
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    {[
                      { id: 'early bird', label: 'طائر الصباح', icon: '🌅' },
                      { id: 'night owl', label: 'بومة الليل', icon: '🌙' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => { playSFX('click'); setInputs(prev => ({ ...prev, timePref: opt.id })); }}
                        className={`p-5 rounded-2xl border-3 text-right transition-all flex items-center justify-between group h-20 ${
                          inputs.timePref === opt.id 
                            ? 'bg-mtn-blue border-mtn-blue text-mtn-white shadow-mtn-sm -translate-y-1' 
                            : 'bg-mtn-grey border-mtn-blue/10 text-mtn-black hover:border-mtn-blue/40'
                        }`}
                      >
                        <span className="text-xl font-black">{opt.label}</span>
                        <span className="text-3xl group-hover:scale-110 transition-transform">{opt.icon}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button 
                onClick={() => { playSFX('click'); handleSubmitInputs(); }}
                disabled={!inputs.app || !inputs.usageHabit || !inputs.timePref}
                className={`w-full py-6 rounded-2xl font-black text-2xl flex items-center justify-center gap-4 border-3 border-mtn-blue transition-all ${
                  inputs.app && inputs.usageHabit && inputs.timePref
                    ? 'bg-mtn-blue text-mtn-white shadow-mtn hover:-translate-y-1 hover:-translate-x-1'
                    : 'bg-mtn-blue/20 text-mtn-blue/30 cursor-not-allowed border-mtn-blue/10'
                }`}
              >
                اكشف عن هويتي الرقمية
                <Zap className="w-8 h-8 text-mtn-yellow fill-mtn-yellow" />
              </button>
            </motion.div>
          )}

          {phase === 'GENERATING' && (
            <motion.div 
              key="generating"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center space-y-12"
            >
              <div className="relative h-64 w-64 mx-auto">
                <motion.div 
                  animate={{ rotate: 360 }}
                  transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                  className="absolute inset-0 border-6 border-dashed border-mtn-blue rounded-full"
                />
                <motion.div 
                  animate={{ scale: [1, 1.1, 1] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute inset-4 bg-mtn-white border-4 border-mtn-blue rounded-full shadow-mtn-sm flex items-center justify-center"
                >
                  <BrainCircuit className="w-24 h-24 text-mtn-blue" />
                </motion.div>
              </div>
              <div className="space-y-4">
                <h2 className="text-5xl font-black text-mtn-blue">جاري قراءة أفكارك...</h2>
                <div className="flex justify-center gap-3">
                  {[0, 1, 2].map(i => (
                    <motion.div 
                      key={i}
                      animate={{ scale: [1, 1.5, 1], backgroundColor: ['#004F91', '#FFCC00', '#004F91'] }}
                      transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                      className="w-4 h-4 rounded-full border-2 border-mtn-blue"
                    />
                  ))}
                </div>
                <p className="text-mtn-blue/40 font-black text-sm uppercase tracking-[0.3em]">Neural Link Synchronizing</p>
              </div>
            </motion.div>
          )}

          {phase === 'REVEAL' && gameData && (
            <motion.div 
              key="reveal"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-6 md:gap-10 items-start py-6"
            >
              <div className="bg-mtn-white border-4 border-mtn-blue rounded-[32px] p-6 md:p-8 shadow-mtn-sm space-y-6 flex flex-col shrink-0">
                <div className="bg-mtn-blue text-mtn-white px-4 py-1.5 rounded-full font-bold text-xs w-fit">
                  توأمك الرقمي
                </div>
                
                <div className="space-y-3">
                  <h2 className="text-4xl md:text-5xl font-black text-mtn-blue leading-[1.1]">{gameData.persona.title}</h2>
                  <p className="text-lg md:text-xl font-bold text-mtn-black/80 leading-relaxed italic">"{gameData.persona.bio}"</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {gameData.persona.traits.map(trait => (
                    <span key={trait} className="px-3 py-1.5 bg-mtn-grey text-mtn-blue rounded-xl font-black text-xs border-2 border-mtn-blue/10">
                      #{trait}
                    </span>
                  ))}
                </div>

                <div className="mt-auto space-y-4 pt-4 border-t-2 border-mtn-grey shrink-0">
                  <div className="bg-mtn-blue/5 border-r-6 border-mtn-blue p-4 rounded-xl space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-widest text-mtn-blue opacity-50">قوتك الخاصة</p>
                    <p className="font-black text-lg text-mtn-blue">{gameData.persona.power_move}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-6 md:space-y-8 flex flex-col justify-center pr-2">
                <div className="bg-mtn-blue rounded-[32px] p-6 md:p-10 text-mtn-white border-4 border-mtn-blue shadow-mtn space-y-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 md:p-4 bg-mtn-yellow text-mtn-blue rounded-full shrink-0">
                      <Trophy className="w-6 h-6 md:w-8 md:h-8" />
                    </div>
                    <div className="text-right">
                      <h3 className="text-2xl md:text-3xl font-black italic">تحدي البيانات المذهل!</h3>
                      <p className="opacity-80 font-bold text-sm md:text-base">كل إجابة صحيحة تقربك من باقة أحلامك</p>
                    </div>
                  </div>
                  <p className="text-base md:text-lg font-medium opacity-90 leading-relaxed">
                    لقد قمنا بتحليل شخصيتك بالكامل. الآن حان الوقت لاختبار ذكائك الرقمي من خلال 5 أسئلة مخصصة لك تماماً. هل أنت مستعد للربح؟
                  </p>
                </div>

                <div className="flex flex-col gap-4">
                  <button 
                    onClick={() => { playSFX('click'); startQuiz(); }}
                    className="w-full py-5 md:py-6 bg-mtn-white text-mtn-blue border-4 border-mtn-blue font-black text-xl md:text-2xl rounded-2xl hover:bg-mtn-grey shadow-mtn hover:-translate-y-1 transition-all flex items-center justify-center gap-4"
                  >
                    ابدأ الاختبار الرابح
                    <ChevronRight className="w-6 h-6 rotate-180 shrink-0" />
                  </button>
                  <button 
                    onClick={() => { playSFX('click'); handleShare(); }}
                    className="flex items-center justify-center gap-2 text-mtn-blue font-black uppercase text-[10px] tracking-widest opacity-60 hover:opacity-100 transition-opacity"
                  >
                    <Share2 className="w-4 h-4" /> مشاركة توأمي الرقمي
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {phase === 'QUIZ' && gameData && (
            <motion.div 
              key="quiz"
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -50 }}
              className="max-w-4xl mx-auto w-full flex flex-col justify-center py-6"
            >
              <div className="bg-mtn-blue p-6 md:p-10 rounded-[32px] shadow-mtn-sm text-mtn-white flex flex-col gap-6 md:gap-8">
                
                <div className="space-y-3 shrink-0">
                  <div className="flex justify-between items-center bg-mtn-white/10 p-3 rounded-xl border border-white/20">
                    <div className="flex items-center gap-2 text-mtn-yellow font-black text-lg">
                      <span className="text-white/60 text-[10px] font-mono mt-0.5">السؤال</span>
                      0{currentQuestionIndex + 1} <span className="text-white/40 text-[10px]">/ 05</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="px-3 py-1 bg-red-500 text-white rounded-lg font-mono font-black border-2 border-mtn-blue text-xs animate-pulse">
                        {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}
                      </div>
                      <div className="px-3 py-1 bg-mtn-white text-mtn-blue rounded-lg font-mono font-black border-2 border-mtn-yellow text-xs">
                        {gameData.questions[currentQuestionIndex].points} PTS
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-black uppercase opacity-60 leading-none">الإجمالي</p>
                        <p className="text-xl font-black text-mtn-yellow leading-none">{score}</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <motion.div 
                      key="progress"
                      initial={{ width: 0 }}
                      animate={{ width: `${((currentQuestionIndex + 1) / 5) * 100}%` }}
                      className="h-full bg-mtn-yellow rounded-full shadow-[0_0_10px_rgba(255,204,0,0.4)]"
                    />
                  </div>
                </div>

                <div className="space-y-6 md:space-y-8 text-right pr-2">
                  <h4 className="text-xl md:text-3xl font-black leading-tight">{gameData.questions[currentQuestionIndex].q}</h4>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 pb-2">
                    {(['A', 'B', 'C', 'D'] as const).map(letter => {
                      const isSelected = selectedAnswer === letter;
                      const isCorrectAnswer = gameData.questions[currentQuestionIndex].answer === letter;
                      const showFeedback = selectedAnswer !== null;

                      let buttonClasses = "group relative w-full p-4 md:p-5 rounded-2xl border-2 font-black text-base md:text-lg transition-all flex items-center gap-4 shadow-sm min-h-[60px] md:min-h-[80px] ";
                      let iconClasses = "w-10 h-10 md:w-12 md:h-12 rounded-full flex flex-shrink-0 items-center justify-center text-xl md:text-2xl transition-colors border-2 ";

                      if (showFeedback) {
                        if (isCorrectAnswer) {
                          buttonClasses += "bg-green-500 border-green-600 text-white translate-y-[-4px] shadow-lg";
                          iconClasses += "bg-white text-green-600 border-green-700";
                        } else if (isSelected) {
                          buttonClasses += "bg-red-500 border-red-600 text-white";
                          iconClasses += "bg-white text-red-600 border-red-700";
                        } else {
                          buttonClasses += "bg-white/10 border-white/20 text-white/30 opacity-50";
                          iconClasses += "bg-white/10 text-white/30 border-white/10";
                        }
                      } else {
                        buttonClasses += "border-white/30 bg-white/10 hover:bg-mtn-yellow hover:border-mtn-yellow text-white hover:text-mtn-blue lg:hover:translate-y-[-4px]";
                        iconClasses += "bg-mtn-yellow text-mtn-blue border-mtn-blue/20 group-hover:bg-mtn-blue group-hover:text-mtn-white";
                      }

                      return (
                        <button
                          key={letter}
                          disabled={showFeedback}
                          onClick={() => { playSFX('click'); handleAnswer(letter); }}
                          className={buttonClasses}
                        >
                          <div className={iconClasses}>
                            {letter === 'A' ? 'أ' : letter === 'B' ? 'ب' : letter === 'C' ? 'ج' : 'د'}
                          </div>
                          <span className="flex-grow text-right leading-tight">{gameData.questions[currentQuestionIndex].options[letter]}</span>
                          {showFeedback && isCorrectAnswer && <CheckCircle2 className="w-6 h-6 md:w-8 md:h-8 text-white ml-2" />}
                          {showFeedback && isSelected && !isCorrectAnswer && <AlertCircle className="w-6 h-6 md:w-8 md:h-8 text-white ml-2" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {phase === 'RESULTS' && (
            <motion.div 
              key="results"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="max-w-4xl mx-auto space-y-10 pb-20"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
                <div className="space-y-8 text-right order-2 md:order-1">
                  <div className="space-y-4">
                    {getReward(score).status === 'WINNER' && (
                      <div className="bg-green-500 text-white px-6 py-2 rounded-full font-black text-xl w-fit mr-auto md:ml-0 inline-block">
                        لقد فزت! 🎉
                      </div>
                    )}
                    <h2 className="text-8xl font-black text-mtn-blue leading-none">{score}</h2>
                    <p className="text-4xl font-black text-mtn-black leading-none uppercase italic">إجمالي النقاط</p>
                    <p className="text-xl text-mtn-black/60 font-medium leading-relaxed">
                      {getReward(score).status === 'WINNER' ? 'أداء مذهل! أنت خبير MTN حقيقي.' : 'أداء جيد! استمر في المحاولة لتصبح خبيراً.'}
                    </p>
                  </div>
                  
                  <div className="bg-mtn-white border-6 border-mtn-blue p-8 rounded-[32px] shadow-mtn space-y-4 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-6 opacity-10">
                      <Trophy className="w-20 h-20 text-mtn-blue" />
                    </div>
                    <div className="relative z-10 space-y-1">
                      <p className="text-xs font-black uppercase text-mtn-blue opacity-50 tracking-widest">مستوى جائزتك</p>
                      <h3 className="text-5xl font-black text-mtn-blue">{getReward(score).title}</h3>
                      <p className="text-2xl font-bold text-mtn-black mb-4">{getReward(score).desc}</p>
                    </div>
                    <div className="relative z-10 pt-4 flex justify-start">
                      <div className="px-8 py-3 bg-mtn-yellow text-mtn-blue rounded-xl font-black text-lg border-2 border-mtn-blue shadow-sm">
                        التوجه للمنصة للاستلام
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-center order-1 md:order-2">
                  <div className="relative">
                    <motion.div 
                      animate={{ scale: [1, 1.05, 1], rotate: [0, 5, -5, 0] }}
                      transition={{ duration: 4, repeat: Infinity }}
                    >
                      <Trophy className="w-64 h-64 text-mtn-blue drop-shadow-2xl" />
                    </motion.div>
                    <div className="absolute inset-0 bg-white/20 blur-3xl -z-10 rounded-full" />
                  </div>
                </div>
              </div>

              <div className="flex justify-center gap-6 pt-10">
                <button 
                  onClick={() => { playSFX('click'); window.location.reload(); }}
                  className="px-10 py-5 border-4 border-mtn-blue bg-mtn-white text-mtn-blue rounded-2xl font-black text-xl hover:bg-mtn-grey transition-all flex items-center justify-center gap-3 shadow-mtn-sm"
                >
                  <RefreshCcw className="w-6 h-6" />
                  جرب مرة أخرى
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <div className="relative z-30 shrink-0 h-28 md:h-32 flex flex-col items-center justify-center px-6 md:px-10 pb-4 pointer-events-none mt-auto">
        <div className="w-full max-w-5xl h-16 md:h-20 bg-mtn-white border-4 border-mtn-blue rounded-full shadow-mtn flex items-center px-4 md:px-8 gap-4 md:gap-8 pointer-events-auto">
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center flex-shrink-0 bg-mtn-blue">
             <BrainCircuit className="w-5 h-5 md:w-6 md:h-6 text-mtn-white" />
          </div>
          
          <div className="flex-grow flex items-center gap-2 h-8 px-2 md:px-4 overflow-hidden">
            {speechStatus === 'speaking' ? (
              <div className="flex items-center gap-1 flex-1 justify-center shrink-0">
                {[...Array(clamp(Math.floor(window.innerWidth / 40), 10, 25))].map((_, i) => (
                  <motion.div
                    key={i}
                    animate={{ height: [10, Math.random() * 30 + 10, 10] }}
                    transition={{ repeat: Infinity, duration: 0.4, delay: i * 0.04 }}
                    className="w-1 md:w-1.5 rounded-full bg-mtn-blue text-mtn-blue"
                  />
                ))}
              </div>
            ) : (
              <div className="h-[2px] w-full bg-mtn-blue/20 rounded-full" />
            )}
          </div>

          <div className="text-mtn-blue font-black text-[10px] md:text-lg whitespace-nowrap pl-2 md:pl-4 shrink">
            {speechStatus === 'speaking' ? 'جاري التحدث...' : 'اختبر ذكاءك مع MTN'}
          </div>
        </div>
        <footer className="mt-2 text-center text-mtn-blue/30 text-[9px] font-black tracking-widest uppercase">
          © 2026 MTN Interactive | Powered by Gemini AI
        </footer>
      </div>

      <AnimatePresence>
        {showShareModal && gameData && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center px-6 bg-mtn-black/80 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-mtn-white w-full max-w-lg rounded-[40px] overflow-hidden border-6 border-mtn-blue shadow-2xl relative"
            >
              <button 
                onClick={() => setShowShareModal(false)}
                className="absolute top-6 left-6 p-2 bg-mtn-grey rounded-full text-mtn-blue hover:scale-110 transition-transform"
              >
                <X className="w-6 h-6" />
              </button>

              <div className="p-8 md:p-12 space-y-8">
                <div id="share-card" className="bg-mtn-blue p-8 rounded-[32px] text-mtn-white space-y-6 shadow-xl border-4 border-white/20">
                  <div className="flex justify-between items-start">
                    <div className="px-4 py-1 bg-mtn-yellow text-mtn-blue rounded-full font-black text-[10px] uppercase">
                      My Digital Twin
                    </div>
                    <Smartphone className="w-6 h-6 text-mtn-yellow" />
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-4xl font-black leading-none">{gameData.persona.title}</h3>
                    <p className="text-lg font-medium opacity-80 leading-relaxed italic">"{gameData.persona.bio}"</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {gameData.persona.traits.map(trait => (
                      <span key={trait} className="px-3 py-1 bg-white/10 rounded-lg text-xs font-bold border border-white/10 italic">
                        #{trait}
                      </span>
                    ))}
                  </div>

                  <div className="pt-6 border-t border-white/10 flex justify-between items-end">
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-mtn-yellow uppercase tracking-widest">Special Power</p>
                      <p className="font-black text-xl">{gameData.persona.power_move}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase opacity-60">MTN Mind Reader</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <button 
                    onClick={() => {
                      const text = `أنا "${gameData.persona.title}" في اختبار MTN Mind Reader! 🌟\n"${gameData.persona.bio}"\n#MTNMINDREADER`;
                      navigator.clipboard.writeText(text);
                      playSFX('success');
                      alert('تم نسخ النص لمشاركته!');
                    }}
                    className="w-full py-4 bg-mtn-blue text-mtn-white rounded-2xl font-black text-lg flex items-center justify-center gap-3 hover:translate-y-[-2px] transition-all"
                  >
                    <Download className="w-5 h-5" />
                    نسخ النص للمشاركة
                  </button>
                  <p className="text-center text-mtn-blue/60 text-xs font-bold">يمكنك أيضاً التقاط صورة (Screenshot) للبطاقة لمشاركتها!</p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
