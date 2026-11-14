import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ErrorStateComponent } from './error-state.component';

describe('ErrorStateComponent', () => {
  let fixture: ComponentFixture<ErrorStateComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ErrorStateComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ErrorStateComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should render default title', () => {
    expect(el.querySelector('.error-state__title')?.textContent?.trim()).toBe('Something went wrong');
  });

  it('should render custom title and message', () => {
    fixture.componentRef.setInput('title', 'Network Error');
    fixture.componentRef.setInput('message', 'Failed to reach server');
    fixture.detectChanges();

    expect(el.querySelector('.error-state__title')?.textContent?.trim()).toBe('Network Error');
    expect(el.querySelector('.error-state__message')?.textContent?.trim()).toBe('Failed to reach server');
  });

  it('should emit retry output when button clicked', () => {
    let emitted = false;
    fixture.componentInstance.retry.subscribe(() => {
      emitted = true;
    });

    const button = el.querySelector('button') as HTMLButtonElement;
    expect(button).toBeTruthy();
    button.click();

    expect(emitted).toBe(true);
  });

  it('should hide retry button when showRetry is false', () => {
    fixture.componentRef.setInput('showRetry', false);
    fixture.detectChanges();

    expect(el.querySelector('button')).toBeNull();
  });
});

