import type { BiomeDefinition, EventBus, WeatherKind } from '../core/contracts';

type LocalClimate = Pick<BiomeDefinition, 'id' | 'dimension' | 'climate'>;
export class WeatherSystem {
  private current: WeatherKind = 'clear';
  private last: WeatherKind = 'clear';
  private biome?: LocalClimate;
  private remaining = 100;
  private thunder = 0;
  constructor(
    private bus?: EventBus,
    private random: () => number = Math.random
  ) {}
  get weather() {
    return this.current;
  }
  getEffectiveWeather(biome?: LocalClimate): WeatherKind {
    if (!biome) return this.current;
    if (biome.dimension === 'nether' || biome.dimension === 'end' || biome.id.includes('desert'))
      return 'clear';
    if (this.current !== 'clear' && biome.climate.temperature <= -0.3) return 'snow';
    return this.current;
  }
  private notify() {
    const weather = this.getEffectiveWeather(this.biome);
    if (weather !== this.last) {
      this.last = weather;
      this.thunder = 0;
      this.bus?.emit('weather:changed', { weather });
    }
    return weather;
  }
  setWeather(w: WeatherKind) {
    this.current = w;
    this.remaining = (w === 'clear' ? 95 : w === 'storm' ? 32 : 60) + this.random() * 40;
    this.notify();
  }
  update(dt: number, biome: LocalClimate) {
    this.biome = biome;
    if (Number.isFinite(dt) && dt > 0) {
      this.remaining -= dt;
      if (this.remaining <= 0) {
        this.setWeather(
          this.current === 'clear' || this.current === 'storm'
            ? 'rain'
            : this.current === 'rain' && this.random() < 0.4
              ? 'storm'
              : 'clear'
        );
      }
      this.thunder -= dt;
    }
    const weather = this.notify();
    if (weather === 'storm' && this.thunder <= 0) {
      this.thunder = 5 + this.random() * 10;
      this.bus?.emit('sound:play', { kind: 'thunder' });
    }
    return weather;
  }
}
