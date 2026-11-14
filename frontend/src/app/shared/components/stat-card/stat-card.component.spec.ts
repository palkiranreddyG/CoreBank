import { TestBed, ComponentFixture } from '@angular/core/testing';
import { StatCardComponent } from './stat-card.component';

describe('StatCardComponent', () => {
  let fixture: ComponentFixture<StatCardComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(StatCardComponent);
    fixture.componentRef.setInput('label', 'Total Accounts');
    fixture.componentRef.setInput('value', '12');
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should render label and string value', () => {
    expect(el.querySelector('.stat-card__label')?.textContent?.trim()).toBe('Total Accounts');
    expect(el.querySelector('.stat-card__text')?.textContent?.trim()).toBe('12');
  });

  it('should render money component when isMoney is true', () => {
    fixture.componentRef.setInput('isMoney', true);
    fixture.componentRef.setInput('value', 250000);
    fixture.detectChanges();

    expect(el.querySelector('app-money')).toBeTruthy();
    expect(el.textContent).toContain('₹');
  });

  it('should render positive trend when specified', () => {
    fixture.componentRef.setInput('trend', '+4.5% this month');
    fixture.componentRef.setInput('trendPositive', true);
    fixture.detectChanges();

    const trendEl = el.querySelector('.stat-card__trend');
    expect(trendEl?.textContent?.trim()).toBe('+4.5% this month');
    expect(trendEl?.classList.contains('stat-card__trend--positive')).toBe(true);
  });

  it('should render negative trend when trendPositive is false', () => {
    fixture.componentRef.setInput('trend', '-2.1% this month');
    fixture.componentRef.setInput('trendPositive', false);
    fixture.detectChanges();

    const trendEl = el.querySelector('.stat-card__trend');
    expect(trendEl?.textContent?.trim()).toBe('-2.1% this month');
    expect(trendEl?.classList.contains('stat-card__trend--negative')).toBe(true);
  });
});

