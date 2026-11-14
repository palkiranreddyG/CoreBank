import { TestBed, ComponentFixture } from '@angular/core/testing';
import { MoneyComponent } from './money.component';

describe('MoneyComponent', () => {
  let fixture: ComponentFixture<MoneyComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MoneyComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MoneyComponent);
    fixture.componentRef.setInput('amount', 50000);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should render formatted currency', () => {
    expect(el.textContent).toContain('₹');
    expect(el.textContent).toContain('50,000.00');
  });

  it('should apply cb-tabular class for tabular numbers', () => {
    expect(el.querySelector('.cb-tabular')).toBeTruthy();
  });

  it('should apply size classes', () => {
    fixture.componentRef.setInput('size', 'large');
    fixture.detectChanges();
    expect(el.querySelector('.cb-money--large')).toBeTruthy();

    fixture.componentRef.setInput('size', 'small');
    fixture.detectChanges();
    expect(el.querySelector('.cb-money--small')).toBeTruthy();
  });
});

