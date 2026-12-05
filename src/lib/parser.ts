export interface ParsedTopic {
  name: string;
  subject: string;
  difficulty: 1 | 2 | 3;
  est_minutes: number;
}

const estimateDifficultyAndTime = (name: string, subject: string): ParsedTopic => {
  const isHard = /advanced|theorem|proof|derivation|algorithm|dynamic|integral|differential|thermodynamic|optimi[sz]|complexity|transform|probability|mechanism|circuit|quantum/i.test(name);
  const isEasy = /intro|basic|overview|history|definition/i.test(name);
  const difficulty: 1 | 2 | 3 = isHard ? 3 : isEasy ? 1 : name.length > 38 ? 3 : 2;
  const timeMap: Record<1 | 2 | 3, number> = { 1: 60, 2: 90, 3: 130 };

  return {
    name: name.slice(0, 60),
    subject,
    difficulty,
    est_minutes: timeMap[difficulty],
  };
};

export function parseSyllabus(text: string): ParsedTopic[] {
  let currentSubject = 'General';
  const topics: ParsedTopic[] = [];
  const sanitized = text.replace(/[<>"&]/g, '');

  sanitized.split('\n').forEach((row) => {
    const line = row.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    if (line.length < 2) return;

    const subjectMatch = line.match(/^([^:]{2,40}):\s*(.*)$/);
    let items: string[];

    if (subjectMatch) {
      currentSubject = subjectMatch[1].trim();
      items = subjectMatch[2].split(/,(?![^(]*\))|;/);
    } else {
      items = line.split(/,(?![^(]*\))|;/);
    }

    items
      .map((item) => item.trim())
      .filter((item) => item.length > 1)
      .forEach((itemName) => {
        const alreadyExists = topics.some(
          (t) => t.name.toLowerCase() === itemName.toLowerCase()
        );
        if (!alreadyExists) {
          topics.push(estimateDifficultyAndTime(itemName, currentSubject));
        }
      });
  });

  return topics;
}
