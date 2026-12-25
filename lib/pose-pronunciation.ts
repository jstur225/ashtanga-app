import type { Pose } from './pose-data'

// 拜日的详情标题是梵文口令，A、B 共用同一组计数录音。
const counts = [
  'Samasthitiḥ', 'Ekam', 'Dve', 'Trīṇi', 'Catvāri', 'Pañca', 'Ṣaṭ', 'Sapta', 'Aṣṭau',
  'Nava', 'Daśa', 'Ekādaśa', 'Dvādaśa', 'Trayodaśa', 'Caturdaśa', 'Pañcadaśa', 'Ṣoḍaśa', 'Saptadaśa',
]

// 按体式 ID 明确匹配。只合并主名相同的变体，避免把反三角式等读成正向体式。
const clips: Record<string, string> = {
  'standing-padangusthasana': 'padangusthasana',
  'standing-padahastasana': 'padahastasana',
  'standing-trikonasana-01': 'trikonasana-01',
  'standing-parsvakonasana-01': 'parsvakonasana-01',
  'standing-prasarita-padottanasana-a': 'prasarita-padottanasana',
  'standing-prasarita-padottanasana-b': 'prasarita-padottanasana',
  'standing-prasarita-padottanasana-c': 'prasarita-padottanasana',
  'standing-prasarita-padottanasana-d': 'prasarita-padottanasana',
  'standing-parsvottanasana': 'parsvottanasana',
  'standing-utthita-hasta-padangusthasana-01': 'utthita-hasta-padangusthasana',
  'standing-utthita-hasta-padangusthasana-03': 'utthita-hasta-padangusthasana',
  'standing-ardha-baddha-padmottanasana': 'ardha-baddha-padmottanasana',
  'standing-utkatasana': 'utkatasana',
  'standing-virabhadrasana-1': 'virabhadrasana',
  'standing-virabhadrasana-2': 'virabhadrasana',
  'seated-dandasana': 'dandasana',
  'seated-paschimottanasana-a': 'paschimottanasana',
  'seated-paschimottanasana-b': 'paschimottanasana',
  'seated-paschimottanasana-c': 'paschimottanasana',
  'seated-purvottanasana': 'purvottanasana',
  'seated-ardha-baddha-padma-paschimottanasana': 'ardha-baddha-padma-paschimottanasana',
  'seated-triang-mukha-eka-pada-paschimottanasana': 'triang-mukha-eka-pada-paschimottanasana',
  'seated-janu-sirsasana-a': 'janu-sirsasana',
  'seated-janu-sirsasana-b': 'janu-sirsasana',
  'seated-janu-sirsasana-c': 'janu-sirsasana',
  'seated-marichyasana-a': 'marichyasana',
  'seated-marichyasana-b': 'marichyasana',
  'seated-marichyasana-c': 'marichyasana',
  'seated-marichyasana-d': 'marichyasana',
  'seated-navasana': 'navasana',
  'seated-bhujapidasana-02': 'bhujapidasana-02',
  'seated-kurmasana': 'kurmasana',
  'seated-supta-kurmasana': 'supta-kurmasana',
  'seated-garbha-pindasana': 'garbha-pindasana',
  'seated-kukkutasana': 'kukkutasana',
  'seated-baddha-konasana-a': 'baddha-konasana',
  'seated-baddha-konasana-b': 'baddha-konasana',
  'seated-upavishta-konasana-01': 'upavishta-konasana',
  'seated-upavishta-konasana-02': 'upavishta-konasana',
  'seated-supta-konasana-01': 'supta-konasana',
  'seated-supta-konasana-02': 'supta-konasana',
  'seated-supta-padangusthasana-01': 'supta-padangusthasana',
  'seated-supta-padangusthasana-02': 'supta-padangusthasana',
  'seated-ubhaya-padangusthasana-02': 'ubhaya-padangusthasana-02',
  'seated-urdhva-mukha-paschimottanasana-02': 'urdhva-mukha-paschimottanasana-02',
  'seated-setu-bandhasana': 'setu-bandhasana',
  'finishing-urdhva-dhanurasana': 'urdhva-dhanurasana',
  'finishing-paschimottanasana': 'paschimottanasana-finishing',
  'finishing-sarvangasana': 'sarvangasana',
  'finishing-halasana': 'halasana',
  'finishing-karnapidasana': 'karnapidasana',
  'finishing-urdhva-padmasana': 'urdhva-padmasana',
  'finishing-pindasana': 'pindasana',
  'finishing-matsyasana': 'matsyasana',
  'finishing-uttana-padasana': 'uttana-padasana',
  'finishing-sirsasana-01': 'sirsasana',
  'finishing-sirsasana-02': 'sirsasana',
  'finishing-baddha-padmasana': 'baddha-padmasana',
  'finishing-padmasana': 'padmasana',
  'finishing-utpluthih': 'utpluthih',
  'finishing-savasana': 'savasana',
}

export function getPosePronunciation(pose: Pose): string | null {
  if (pose.section === 'surya-a' || pose.section === 'surya-b') {
    const index = counts.indexOf(pose.name)
    return index < 0 ? null : `/audio/poses/count-${index}.mp3`
  }
  const clip = clips[pose.id]
  // /audio/ 有一年 immutable 缓存，新剪辑使用独立版本，拜日计数沿用原文件。
  return clip ? `/audio/poses/${clip}.mp3?v=2` : null
}
