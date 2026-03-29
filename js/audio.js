// js/audio.js - 音效管理器

export class AudioManager {
  constructor() {
    this.bgm = wx.createInnerAudioContext();
    this.bgm.src = 'audio/bgm.mp3';
    this.bgm.loop = true;
    this.bgm.volume = 0.4;

    this.sfxMove = wx.createInnerAudioContext();
    this.sfxMove.src = 'audio/bullet.mp3';
    this.sfxMove.volume = 0.6;

    this.sfxBoom = wx.createInnerAudioContext();
    this.sfxBoom.src = 'audio/boom.mp3';
    this.sfxBoom.volume = 1.0;
  }

  playBGM() {
    this.bgm.play();
  }

  stopBGM() {
    this.bgm.stop();
  }

  playMove() {
    this.sfxMove.stop();
    this.sfxMove.play();
  }

  playBoom() {
    this.sfxBoom.stop();
    this.sfxBoom.play();
  }
}
