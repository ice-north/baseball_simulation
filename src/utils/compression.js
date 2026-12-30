// ============================================================
// データ圧縮ユーティリティ - compression.js
// LZ-based compression for localStorage
// ============================================================

/**
 * LZ-based string compression (simplified LZ-string implementation)
 * Compresses JSON strings to reduce localStorage usage
 */

const keyStrBase64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";

function compressToBase64(input) {
  if (input == null) return "";
  let bits = 6;

  const context_dictionary = {};
  let context_dictionaryToCreate = {};
  let context_c = "";
  let context_wc = "";
  let context_w = "";
  let context_enlargeIn = 2;
  let context_dictSize = 3;
  let context_numBits = 2;
  let context_data = [];
  let context_data_val = 0;
  let context_data_position = 0;

  for (let ii = 0; ii < input.length; ii++) {
    context_c = input.charAt(ii);
    if (!Object.prototype.hasOwnProperty.call(context_dictionary, context_c)) {
      context_dictionary[context_c] = context_dictSize++;
      context_dictionaryToCreate[context_c] = true;
    }

    context_wc = context_w + context_c;
    if (Object.prototype.hasOwnProperty.call(context_dictionary, context_wc)) {
      context_w = context_wc;
    } else {
      if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate, context_w)) {
        if (context_w.charCodeAt(0) < 256) {
          for (let i = 0; i < context_numBits; i++) {
            context_data_val = (context_data_val << 1);
            if (context_data_position === bits - 1) {
              context_data_position = 0;
              context_data.push(keyStrBase64.charAt(context_data_val));
              context_data_val = 0;
            } else {
              context_data_position++;
            }
          }
          let value = context_w.charCodeAt(0);
          for (let i = 0; i < 8; i++) {
            context_data_val = (context_data_val << 1) | (value & 1);
            if (context_data_position === bits - 1) {
              context_data_position = 0;
              context_data.push(keyStrBase64.charAt(context_data_val));
              context_data_val = 0;
            } else {
              context_data_position++;
            }
            value = value >> 1;
          }
        } else {
          let value = 1;
          for (let i = 0; i < context_numBits; i++) {
            context_data_val = (context_data_val << 1) | value;
            if (context_data_position === bits - 1) {
              context_data_position = 0;
              context_data.push(keyStrBase64.charAt(context_data_val));
              context_data_val = 0;
            } else {
              context_data_position++;
            }
            value = 0;
          }
          value = context_w.charCodeAt(0);
          for (let i = 0; i < 16; i++) {
            context_data_val = (context_data_val << 1) | (value & 1);
            if (context_data_position === bits - 1) {
              context_data_position = 0;
              context_data.push(keyStrBase64.charAt(context_data_val));
              context_data_val = 0;
            } else {
              context_data_position++;
            }
            value = value >> 1;
          }
        }
        context_enlargeIn--;
        if (context_enlargeIn === 0) {
          context_enlargeIn = Math.pow(2, context_numBits);
          context_numBits++;
        }
        delete context_dictionaryToCreate[context_w];
      } else {
        let value = context_dictionary[context_w];
        for (let i = 0; i < context_numBits; i++) {
          context_data_val = (context_data_val << 1) | (value & 1);
          if (context_data_position === bits - 1) {
            context_data_position = 0;
            context_data.push(keyStrBase64.charAt(context_data_val));
            context_data_val = 0;
          } else {
            context_data_position++;
          }
          value = value >> 1;
        }
      }
      context_enlargeIn--;
      if (context_enlargeIn === 0) {
        context_enlargeIn = Math.pow(2, context_numBits);
        context_numBits++;
      }
      context_dictionary[context_wc] = context_dictSize++;
      context_w = String(context_c);
    }
  }

  if (context_w !== "") {
    if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate, context_w)) {
      if (context_w.charCodeAt(0) < 256) {
        for (let i = 0; i < context_numBits; i++) {
          context_data_val = (context_data_val << 1);
          if (context_data_position === bits - 1) {
            context_data_position = 0;
            context_data.push(keyStrBase64.charAt(context_data_val));
            context_data_val = 0;
          } else {
            context_data_position++;
          }
        }
        let value = context_w.charCodeAt(0);
        for (let i = 0; i < 8; i++) {
          context_data_val = (context_data_val << 1) | (value & 1);
          if (context_data_position === bits - 1) {
            context_data_position = 0;
            context_data.push(keyStrBase64.charAt(context_data_val));
            context_data_val = 0;
          } else {
            context_data_position++;
          }
          value = value >> 1;
        }
      } else {
        let value = 1;
        for (let i = 0; i < context_numBits; i++) {
          context_data_val = (context_data_val << 1) | value;
          if (context_data_position === bits - 1) {
            context_data_position = 0;
            context_data.push(keyStrBase64.charAt(context_data_val));
            context_data_val = 0;
          } else {
            context_data_position++;
          }
          value = 0;
        }
        value = context_w.charCodeAt(0);
        for (let i = 0; i < 16; i++) {
          context_data_val = (context_data_val << 1) | (value & 1);
          if (context_data_position === bits - 1) {
            context_data_position = 0;
            context_data.push(keyStrBase64.charAt(context_data_val));
            context_data_val = 0;
          } else {
            context_data_position++;
          }
          value = value >> 1;
        }
      }
      context_enlargeIn--;
      if (context_enlargeIn === 0) {
        context_enlargeIn = Math.pow(2, context_numBits);
        context_numBits++;
      }
      delete context_dictionaryToCreate[context_w];
    } else {
      let value = context_dictionary[context_w];
      for (let i = 0; i < context_numBits; i++) {
        context_data_val = (context_data_val << 1) | (value & 1);
        if (context_data_position === bits - 1) {
          context_data_position = 0;
          context_data.push(keyStrBase64.charAt(context_data_val));
          context_data_val = 0;
        } else {
          context_data_position++;
        }
        value = value >> 1;
      }
    }
    context_enlargeIn--;
    if (context_enlargeIn === 0) {
      context_enlargeIn = Math.pow(2, context_numBits);
      context_numBits++;
    }
  }

  // Mark the end of the stream
  let value = 2;
  for (let i = 0; i < context_numBits; i++) {
    context_data_val = (context_data_val << 1) | (value & 1);
    if (context_data_position === bits - 1) {
      context_data_position = 0;
      context_data.push(keyStrBase64.charAt(context_data_val));
      context_data_val = 0;
    } else {
      context_data_position++;
    }
    value = value >> 1;
  }

  // Flush the last char
  while (true) {
    context_data_val = (context_data_val << 1);
    if (context_data_position === bits - 1) {
      context_data.push(keyStrBase64.charAt(context_data_val));
      break;
    } else {
      context_data_position++;
    }
  }

  return context_data.join('');
}

function decompressFromBase64(input) {
  if (input == null) return "";
  if (input === "") return null;

  const getBaseValue = (alphabet, character) => {
    return alphabet.indexOf(character);
  };

  let length = input.length;
  const resetValue = 32;
  let enlargeIn = 4;
  let dictSize = 4;
  let numBits = 3;
  let entry = "";
  let result = [];
  let w;
  let c;
  let resb;
  const dictionary = { 0: 0, 1: 1, 2: 2 };

  const data = { val: getBaseValue(keyStrBase64, input.charAt(0)), position: resetValue, index: 1 };

  for (let i = 0; i < 3; i++) {
    dictionary[i] = i;
  }

  let bits_val = 0;
  let maxpower = Math.pow(2, 2);
  let power = 1;
  while (power !== maxpower) {
    resb = data.val & data.position;
    data.position >>= 1;
    if (data.position === 0) {
      data.position = resetValue;
      data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
    }
    bits_val |= (resb > 0 ? 1 : 0) * power;
    power <<= 1;
  }

  const next = bits_val;
  switch (next) {
    case 0:
      bits_val = 0;
      maxpower = Math.pow(2, 8);
      power = 1;
      while (power !== maxpower) {
        resb = data.val & data.position;
        data.position >>= 1;
        if (data.position === 0) {
          data.position = resetValue;
          data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
        }
        bits_val |= (resb > 0 ? 1 : 0) * power;
        power <<= 1;
      }
      c = String.fromCharCode(bits_val);
      break;
    case 1:
      bits_val = 0;
      maxpower = Math.pow(2, 16);
      power = 1;
      while (power !== maxpower) {
        resb = data.val & data.position;
        data.position >>= 1;
        if (data.position === 0) {
          data.position = resetValue;
          data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
        }
        bits_val |= (resb > 0 ? 1 : 0) * power;
        power <<= 1;
      }
      c = String.fromCharCode(bits_val);
      break;
    case 2:
      return "";
  }

  dictionary[3] = c;
  w = c;
  result.push(c);

  while (true) {
    if (data.index > length) {
      return "";
    }

    bits_val = 0;
    maxpower = Math.pow(2, numBits);
    power = 1;
    while (power !== maxpower) {
      resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) {
        data.position = resetValue;
        data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
      }
      bits_val |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }

    c = bits_val;
    switch (c) {
      case 0:
        bits_val = 0;
        maxpower = Math.pow(2, 8);
        power = 1;
        while (power !== maxpower) {
          resb = data.val & data.position;
          data.position >>= 1;
          if (data.position === 0) {
            data.position = resetValue;
            data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
          }
          bits_val |= (resb > 0 ? 1 : 0) * power;
          power <<= 1;
        }
        dictionary[dictSize++] = String.fromCharCode(bits_val);
        c = dictSize - 1;
        enlargeIn--;
        break;
      case 1:
        bits_val = 0;
        maxpower = Math.pow(2, 16);
        power = 1;
        while (power !== maxpower) {
          resb = data.val & data.position;
          data.position >>= 1;
          if (data.position === 0) {
            data.position = resetValue;
            data.val = getBaseValue(keyStrBase64, input.charAt(data.index++));
          }
          bits_val |= (resb > 0 ? 1 : 0) * power;
          power <<= 1;
        }
        dictionary[dictSize++] = String.fromCharCode(bits_val);
        c = dictSize - 1;
        enlargeIn--;
        break;
      case 2:
        return result.join('');
    }

    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }

    if (dictionary[c]) {
      entry = dictionary[c];
    } else {
      if (c === dictSize) {
        entry = w + w.charAt(0);
      } else {
        return null;
      }
    }
    result.push(entry);

    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;

    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }

    w = entry;
  }
}

/**
 * Optimize save data to reduce size before compression
 * @param {Object} saveData - Save data to optimize
 * @returns {Object} Optimized save data
 */
function stripPoolPlayer(p) {
  const { seasonStats, careerStats, gameLog, lastAtBat, lastPitch, ...core } = p;
  if (core.catching && core.position !== 'catcher' && !core.catching.lead) delete core.catching;
  return core;
}

export function optimizeSaveData(saveData) {
  // 保存元の React state やグローバルデータを変更しない。必要な枝だけコピーする。
  const optimized = { ...saveData };

  // Optimize teamsData - remove non-essential player fields
  if (optimized.teamsData) {
    optimized.teamsData = { ...optimized.teamsData };
    Object.keys(optimized.teamsData).forEach(teamName => {
      const team = { ...optimized.teamsData[teamName] };
      optimized.teamsData[teamName] = team;
      if (team.players) {
        team.players = team.players.map(p => {
          // Remove large nested objects that can be recalculated
          const { gameLog, lastAtBat, lastPitch, ...essentialData } = p;
          // Trim pitching change balls to just names (not full objects)
          if (essentialData.pitching?.changeBalls) {
            essentialData.pitching = {
              ...essentialData.pitching,
              changeBalls: essentialData.pitching.changeBalls.map(b =>
                typeof b === 'object' ? b.name || b.type : b
              )
            };
          }
          return essentialData;
        });
      }
    });
  }

  // seasonData は試合詳細・中止フラグ・シリーズ情報を再開時にも使うので削らない。

  // Optimize universityPool - strip zero-value stats from pool players
  if (optimized.universityPool) {
    optimized.universityPool = { ...optimized.universityPool };
    if (optimized.universityPool.highSchool?.players) {
      optimized.universityPool.highSchool = {
        ...optimized.universityPool.highSchool,
        players: optimized.universityPool.highSchool.players.map(stripPoolPlayer)
      };
    }
    if (optimized.universityPool.university) {
      optimized.universityPool.university = { ...optimized.universityPool.university };
      for (const year of Object.keys(optimized.universityPool.university)) {
        optimized.universityPool.university[year] = optimized.universityPool.university[year].map(entry => {
          if (entry.player) return { ...entry, player: stripPoolPlayer(entry.player) };
          return entry;
        });
      }
    }
  }

  return optimized;
}

/**
 * Compress JSON data for localStorage (synchronous LZ fallback)
 * @param {Object} data - Data to compress
 * @returns {string} Compressed string
 */
export function compressData(data) {
  const jsonStr = JSON.stringify(optimizeSaveData(data));
  return 'LZ:' + compressToBase64(jsonStr);
}

// 長い字を少しずつバイト列にして流す（一度に直すと、大きな保存で画面が固まる）
const PIECE = 1 << 18;
function textStream(text) {
  const encoder = new TextEncoder();
  let at = 0;
  return new ReadableStream({
    async pull(controller) {
      if (at >= text.length) { controller.close(); return; }
      let end = Math.min(at + PIECE, text.length);
      const last = text.charCodeAt(end - 1);
      if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1; // 2つで1字のものを割らない
      controller.enqueue(encoder.encode(text.slice(at, end)));
      at = end;
      // 画面を見ている間だけ間を空ける（隠れた画面の setTimeout は1秒ごとに遅らされ、保存が終わらなくなる）
      if (typeof document !== 'undefined' && !document.hidden) await new Promise((resolve) => { setTimeout(resolve, 0); });
    },
  });
}

/**
 * Compress JSON data using native CompressionStream API (async, much faster).
 * Falls back to synchronous LZ if CompressionStream is unavailable.
 * @param {Object} data - Data to compress
 * @returns {Promise<string>} Compressed string with 'GZ:' or 'LZ:' prefix
 */
export async function compressDataAsync(data) {
  const jsonStr = JSON.stringify(optimizeSaveData(data));

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const stream = textStream(jsonStr).pipeThrough(cs);
      const buf = await new Response(stream).arrayBuffer();
      const bytes = new Uint8Array(buf);
      // Chunk-based binary→base64 to avoid stack overflow on large data
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, bytes.byteLength)));
      }
      return 'GZ:' + btoa(binary);
    } catch (e) {
      console.warn('CompressionStream失敗、LZにフォールバック:', e);
    }
  }

  return 'LZ:' + compressToBase64(jsonStr);
}

/**
 * Decompress data from localStorage (supports GZ:, LZ:, and plain JSON).
 * @param {string} compressed - Compressed string
 * @returns {Promise<Object|null>} Decompressed data or null if failed
 */
export async function decompressDataAsync(compressed) {
  if (!compressed) return null;

  if (compressed.startsWith('GZ:')) {
    try {
      const binary = atob(compressed.slice(3));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      const text = await new Response(stream).text();
      return JSON.parse(text);
    } catch (e) {
      console.error('GZ解凍失敗:', e);
      return null;
    }
  }

  // LZ: or plain JSON — use synchronous path
  return decompressData(compressed);
}

/**
 * Decompress data from localStorage
 * @param {string} compressed - Compressed string
 * @returns {Object|null} Decompressed data or null if failed
 */
export function decompressData(compressed) {
  if (!compressed) return null;

  // Check if data is compressed (has LZ: prefix)
  if (compressed.startsWith('LZ:')) {
    const decompressed = decompressFromBase64(compressed.slice(3));
    if (decompressed) {
      return JSON.parse(decompressed);
    }
    return null;
  }

  // Not compressed, try to parse as JSON directly (for old save data)
  try {
    return JSON.parse(compressed);
  } catch (e) {
    return null;
  }
}


